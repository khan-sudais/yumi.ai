// Licence API: POST /v1/activate, POST /v1/refresh, POST /v1/deactivate, GET /v1/health
import { createServer } from "node:http";
import { audit, loadReasons, loadSettings } from "./db.mjs";
import { buildSignal, signSignal } from "./status.mjs";
import {
  cleanText,
  fromB64u,
  isPublicId,
  licenceKeyHash,
  newPublicId,
  normalizeLicenceKey,
  sha256b64u,
  verifyReplaceSignature,
  verifyRequestSignature,
} from "./util.mjs";

const MAX_BODY = 8 * 1024;
const NONCE_RE = /^[A-Za-z0-9_-]{16,64}$/;
const PUBKEY_RE = /^[A-Za-z0-9_-]{43}$/;

class HttpError extends Error {
  constructor(status, error, message) {
    super(message || error);
    this.status = status;
    this.body = { error, ...(message ? { message } : {}) };
  }
}

// Simple fixed-window limiter (in memory; one server process).
export class RateLimiter {
  constructor(now = () => Date.now()) {
    this.now = now;
    this.buckets = new Map();
    this.timer = setInterval(() => this.prune(), 60_000);
    this.timer.unref?.();
  }
  /** Adds one hit; returns false when over limit. */
  hit(key, limit, windowSec) {
    const t = this.now();
    let b = this.buckets.get(key);
    if (!b || b.resetAt <= t) {
      b = { count: 0, resetAt: t + windowSec * 1000 };
      this.buckets.set(key, b);
    }
    b.count += 1;
    return b.count <= limit;
  }
  count(key) {
    const b = this.buckets.get(key);
    return b && b.resetAt > this.now() ? b.count : 0;
  }
  prune() {
    const t = this.now();
    for (const [k, b] of this.buckets) if (b.resetAt <= t) this.buckets.delete(k);
  }
  close() {
    clearInterval(this.timer);
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooBig = false;
    req.on("data", (c) => {
      size += c.length;
      if (size > 1024 * 1024) {
        req.destroy();
        return;
      }
      if (size > MAX_BODY) tooBig = true;
      if (!tooBig) chunks.push(c);
    });
    req.on("end", () => (tooBig ? reject(new HttpError(413, "body_too_large")) : resolve(Buffer.concat(chunks))));
    req.on("error", reject);
  });
}

function send(res, status, body) {
  const data = JSON.stringify(body);
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
    "content-length": Buffer.byteLength(data),
  });
  res.end(data);
}

function clientIp(req, trustProxy) {
  if (trustProxy) {
    const xff = req.headers["x-forwarded-for"];
    if (typeof xff === "string" && xff.length > 0) {
      const last = xff.split(",").pop().trim();
      if (last) return last.slice(0, 45);
    }
  }
  return (req.socket.remoteAddress || "unknown").slice(0, 45);
}

async function withTx(pool, fn, lockName = null) {
  const conn = await pool.getConnection();
  let locked = false;
  try {
    if (lockName) {
      // Named lock (needs no table privileges): one activation per licence at a time, held until commit.
      const [[row]] = await conn.query("SELECT GET_LOCK(?, 10) AS ok", [lockName]);
      if (row.ok !== 1) throw new HttpError(503, "busy", "The licence server is busy. Please try again.");
      locked = true;
    }
    await conn.beginTransaction();
    try {
      const out = await fn(conn);
      await conn.commit();
      return out;
    } catch (e) {
      try {
        await conn.rollback();
      } catch {}
      throw e;
    }
  } finally {
    if (locked) {
      try {
        await conn.query("SELECT RELEASE_LOCK(?)", [lockName]);
      } catch {}
    }
    conn.release();
  }
}

export function createLicenceApp({ pool, signer, issuer = "yumi-licence", trustProxy = false, now = () => Date.now(), log = console }) {
  const limiter = new RateLimiter(now);

  async function deviceRank(conn, device) {
    const [[row]] = await conn.query(
      `SELECT COUNT(*) AS n FROM devices
        WHERE licence_id = ? AND status = 'active' AND (first_seen < ? OR (first_seen = ? AND id < ?))`,
      [device.licence_id, device.first_seen, device.first_seen, device.id],
    );
    return Number(row.n) + 1;
  }

  async function issue(conn, { licence, device, nonce, seq }) {
    const [reasons, settings] = await Promise.all([loadReasons(conn), loadSettings(conn)]);
    const rank = device.status === "active" ? await deviceRank(conn, device) : 0;
    const payload = buildSignal({ licence, device, rank, reasons, settings, now: now(), seq, nonce, issuer });
    return { token: signSignal(payload, signer), payload };
  }

  // ---------- POST /v1/activate ----------
  async function activate({ json, body, sig, ip, path }) {
    if (!limiter.hit(`act:${ip}`, 30, 600)) throw new HttpError(429, "rate_limited", "Too many requests. Please wait a few minutes.");
    if (limiter.count(`fail:${ip}`) >= 10) {
      throw new HttpError(429, "too_many_attempts", "Too many wrong licence keys. Please try again in one hour.");
    }
    const { licence_key, device_public_key, nonce } = json;
    if (typeof device_public_key !== "string" || !PUBKEY_RE.test(device_public_key)) throw new HttpError(400, "bad_request");
    if (typeof nonce !== "string" || !NONCE_RE.test(nonce)) throw new HttpError(400, "bad_request");
    const rawKey = fromB64u(device_public_key);
    if (rawKey.length !== 32) throw new HttpError(400, "bad_request");
    if (!verifyRequestSignature(rawKey, path, body, sig)) throw new HttpError(401, "bad_signature");

    const core = normalizeLicenceKey(licence_key);
    if (!core) {
      limiter.hit(`fail:${ip}`, 10, 3600);
      throw new HttpError(400, "invalid_key", "This licence key is not valid. Please check it and try again.");
    }
    const deviceName = cleanText(json.device_name, 120);
    const os = cleanText(json.os, 60);
    const appVersion = cleanText(json.app_version, 40);
    const fp = sha256b64u(rawKey);

    const keyHash = licenceKeyHash(core);
    const [[known]] = await pool.query("SELECT id FROM licences WHERE key_hash = ?", [keyHash]);
    if (!known) {
      limiter.hit(`fail:${ip}`, 10, 3600);
      throw new HttpError(404, "invalid_key", "This licence key is not valid. Please check it and try again.");
    }
    return withTx(pool, async (conn) => {
      const [[licence]] = await conn.query("SELECT * FROM licences WHERE id = ?", [known.id]);
      const reasons = await loadReasons(conn);
      const reasonText = (code, custom) => custom || reasons.get(code)?.message || reasons.get("other")?.message;
      if (licence.status === "blocked") {
        throw new HttpError(403, "licence_blocked", reasonText(licence.reason_code || "other", licence.message));
      }
      if (licence.status === "suspended") {
        throw new HttpError(403, "licence_suspended", reasonText(licence.reason_code || "suspended_by_admin", licence.message));
      }
      if (licence.paid_until && new Date(licence.paid_until).getTime() <= now()) {
        throw new HttpError(403, "licence_expired", reasonText("plan_ended", null));
      }

      // Re-activation on the same computer frees that computer's old seat (proved by the old device key).
      const rep = json.replaces;
      if (rep && typeof rep === "object" && isPublicId(rep.device_id, "dev")) {
        const [[old]] = await conn.query("SELECT * FROM devices WHERE public_id = ? FOR UPDATE", [rep.device_id]);
        if (
          old &&
          old.licence_id === licence.id &&
          old.status === "active" &&
          verifyReplaceSignature(fromB64u(old.public_key), device_public_key, rep.sig)
        ) {
          await conn.query("SET @yumi_actor = 'customer (re-activation on same computer)'");
          await conn.query("UPDATE devices SET status = 'deactivated' WHERE id = ?", [old.id]);
          await conn.query("SET @yumi_actor = NULL");
        }
      }

      let [[device]] = await conn.query("SELECT * FROM devices WHERE key_fp = ? FOR UPDATE", [fp]);
      if (device) {
        if (device.licence_id !== licence.id || device.status !== "active") throw new HttpError(409, "device_key_used");
      } else {
        const [[cnt]] = await conn.query("SELECT COUNT(*) AS n FROM devices WHERE licence_id = ? AND status = 'active'", [licence.id]);
        if (Number(cnt.n) >= licence.devices_allowed) {
          throw new HttpError(
            403,
            "device_limit",
            `${reasonText("device_limit", null)} (${Number(cnt.n)} of ${licence.devices_allowed} in use)`,
          );
        }
        const publicId = newPublicId("dev");
        const t = new Date(now());
        const [ins] = await conn.query(
          `INSERT INTO devices (public_id, licence_id, public_key, key_fp, name, os, app_version, status, seq, first_seen, last_seen, last_ip)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?, ?)`,
          [publicId, licence.id, device_public_key, fp, deviceName, os, appVersion, t, t, ip],
        );
        [[device]] = await conn.query("SELECT * FROM devices WHERE id = ?", [ins.insertId]);
        await audit(conn, {
          actor: "licence-api",
          action: "device_activated",
          licenceId: licence.id,
          deviceId: device.id,
          detail: { name: deviceName, os, app_version: appVersion, ip },
        });
      }
      const seq = device.seq + 1;
      await conn.query("UPDATE devices SET seq = ?, last_seen = ?, last_ip = ?, check_count = check_count + 1 WHERE id = ?", [
        seq,
        new Date(now()),
        ip,
        device.id,
      ]);
      device.seq = seq;
      const { token } = await issue(conn, { licence, device, nonce, seq });
      return { status: 200, body: { token } };
    }, `yumi_lic_${known.id}`);
  }

  // ---------- POST /v1/refresh ----------
  async function refresh({ json, body, sig, ip, path }) {
    if (!limiter.hit(`ref:${ip}`, 600, 600)) throw new HttpError(429, "rate_limited");
    const { device_id, last_seq, nonce } = json;
    if (!isPublicId(device_id, "dev")) throw new HttpError(400, "bad_request");
    if (!Number.isInteger(last_seq) || last_seq < 0 || last_seq > 4294967295) throw new HttpError(400, "bad_request");
    if (typeof nonce !== "string" || !NONCE_RE.test(nonce)) throw new HttpError(400, "bad_request");
    if (!limiter.hit(`dev:${device_id}`, 60, 600)) throw new HttpError(429, "rate_limited");
    const appVersion = cleanText(json.app_version, 40);

    return withTx(pool, async (conn) => {
      const [[device]] = await conn.query("SELECT * FROM devices WHERE public_id = ? FOR UPDATE", [device_id]);
      if (!device) throw new HttpError(404, "unknown_device");
      if (!verifyRequestSignature(fromB64u(device.public_key), path, body, sig)) throw new HttpError(401, "bad_signature");
      const [[licence]] = await conn.query("SELECT * FROM licences WHERE id = ?", [device.licence_id]);
      const settings = await loadSettings(conn);
      const t = now();

      // Copied-installation check: every check-in must present the counter from the previous answer.
      if (device.status === "active" && last_seq !== device.seq) {
        const recent = device.last_copy_flag_at && t - new Date(device.last_copy_flag_at).getTime() < 24 * 3600 * 1000;
        const flags = (recent ? device.copy_flags : 0) + 1;
        const limit = Math.max(2, Number.parseInt(settings.get("copy_flag_limit") ?? "3", 10) || 3);
        await conn.query("UPDATE devices SET copy_flags = ?, last_copy_flag_at = ? WHERE id = ?", [flags, new Date(t), device.id]);
        await audit(conn, {
          actor: "licence-api",
          action: "possible_copy",
          licenceId: device.licence_id,
          deviceId: device.id,
          detail: { expected: device.seq, got: last_seq, flags, ip },
        });
        device.copy_flags = flags;
        if (flags >= limit) {
          await conn.query("SET @yumi_actor = 'licence-api (copy detection)'");
          await conn.query("UPDATE devices SET status = 'removed', reason_code = 'device_copied', message = NULL WHERE id = ?", [device.id]);
          await conn.query("SET @yumi_actor = NULL");
          device.status = "removed";
          device.reason_code = "device_copied";
          device.message = null;
        }
      }

      const seq = device.seq + 1;
      await conn.query(
        "UPDATE devices SET seq = ?, last_seen = ?, last_ip = ?, app_version = COALESCE(?, app_version), check_count = check_count + 1 WHERE id = ?",
        [seq, new Date(t), ip, appVersion, device.id],
      );
      device.seq = seq;
      const { token } = await issue(conn, { licence, device, nonce, seq });
      return { status: 200, body: { token } };
    });
  }

  // ---------- POST /v1/deactivate ----------
  async function deactivate({ json, body, sig, ip, path }) {
    if (!limiter.hit(`dea:${ip}`, 30, 600)) throw new HttpError(429, "rate_limited");
    const { device_id, nonce } = json;
    if (!isPublicId(device_id, "dev")) throw new HttpError(400, "bad_request");
    if (typeof nonce !== "string" || !NONCE_RE.test(nonce)) throw new HttpError(400, "bad_request");
    return withTx(pool, async (conn) => {
      const [[device]] = await conn.query("SELECT * FROM devices WHERE public_id = ? FOR UPDATE", [device_id]);
      if (!device) throw new HttpError(404, "unknown_device");
      if (!verifyRequestSignature(fromB64u(device.public_key), path, body, sig)) throw new HttpError(401, "bad_signature");
      if (device.status === "active") {
        await conn.query("SET @yumi_actor = 'customer (yumi licence deactivate)'");
        await conn.query("UPDATE devices SET status = 'deactivated', last_seen = ?, last_ip = ? WHERE id = ?", [new Date(now()), ip, device.id]);
        await conn.query("SET @yumi_actor = NULL");
      }
      return { status: 200, body: { ok: true } };
    });
  }

  const routes = { "/v1/activate": activate, "/v1/refresh": refresh, "/v1/deactivate": deactivate };

  async function handler(req, res) {
    try {
      const path = new URL(req.url || "/", "http://localhost").pathname;
      if (path === "/v1/health") {
        if (req.method !== "GET") throw new HttpError(405, "method_not_allowed");
        return send(res, 200, { ok: true, time: Math.floor(now() / 1000) });
      }
      const route = routes[path];
      if (!route) throw new HttpError(404, "not_found");
      if (req.method !== "POST") throw new HttpError(405, "method_not_allowed");
      if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json")) {
        throw new HttpError(415, "unsupported_media_type");
      }
      const body = await readBody(req);
      let json;
      try {
        json = JSON.parse(body.toString("utf8"));
      } catch {
        throw new HttpError(400, "bad_json");
      }
      if (!json || typeof json !== "object" || Array.isArray(json)) throw new HttpError(400, "bad_request");
      const out = await route({ json, body, sig: req.headers["x-yumi-signature"], ip: clientIp(req, trustProxy), path });
      return send(res, out.status, out.body);
    } catch (e) {
      if (e instanceof HttpError) return send(res, e.status, e.body);
      log.error?.(`[licence-api] ${e?.code || ""} ${e?.message || e}`);
      return send(res, 500, { error: "server_error" });
    }
  }

  const server = createServer((req, res) => {
    handler(req, res);
  });
  server.headersTimeout = 10_000;
  server.requestTimeout = 15_000;
  server.on("close", () => limiter.close());
  return server;
}
