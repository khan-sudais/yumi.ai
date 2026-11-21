// Admin operations. Used by admin.mjs today and by the admin panel back end later.
// The admin panel can also edit MySQL directly; these functions show exactly which columns to change.
import { isYumiVersion } from "./status.mjs";
import { generateLicenceKey, licenceKeyHash, licenceKeyHint, newPublicId, normalizeLicenceKey } from "./util.mjs";

export class AdminError extends Error {}

const DAY = 24 * 3600 * 1000;

async function withActor(pool, actor, fn) {
  const conn = await pool.getConnection();
  try {
    await conn.query("SET @yumi_actor = ?", [actor]);
    return await fn(conn);
  } finally {
    try {
      await conn.query("SET @yumi_actor = NULL");
    } catch {}
    conn.release();
  }
}

export async function findLicence(q, ref) {
  if (typeof ref !== "string" || !ref) throw new AdminError("licence reference required (lic_… id, licence key, or email)");
  let rows;
  if (ref.startsWith("lic_")) [rows] = await q.query("SELECT * FROM licences WHERE public_id = ?", [ref]);
  else if (ref.includes("@")) {
    [rows] = await q.query(
      "SELECT l.* FROM licences l JOIN customers c ON c.id = l.customer_id WHERE c.email = ? ORDER BY l.id",
      [ref.toLowerCase()],
    );
  } else {
    const core = normalizeLicenceKey(ref);
    if (!core) throw new AdminError("not a licence id, email or key");
    [rows] = await q.query("SELECT * FROM licences WHERE key_hash = ?", [licenceKeyHash(core)]);
  }
  if (rows.length === 0) throw new AdminError(`no licence found for ${ref}`);
  if (rows.length > 1) throw new AdminError(`${rows.length} licences for ${ref}; use the lic_… id: ${rows.map((r) => r.public_id).join(", ")}`);
  return rows[0];
}

async function checkReason(q, code) {
  if (code === null || code === undefined) return null;
  const [[row]] = await q.query("SELECT code FROM reasons WHERE code = ?", [code]);
  if (!row) throw new AdminError(`unknown reason "${code}" (see: reasons)`);
  return code;
}

function parseUntil(opts, now) {
  if (opts.noEnd) return null;
  if (opts.until) {
    const d = new Date(/T/.test(opts.until) ? opts.until : `${opts.until}T23:59:59Z`);
    if (Number.isNaN(d.getTime())) throw new AdminError("bad --until date (use YYYY-MM-DD)");
    return d;
  }
  const days = Number(opts.days ?? 30);
  if (!Number.isFinite(days) || days <= 0 || days > 36500) throw new AdminError("bad --days");
  return new Date(now + days * DAY);
}

export async function createLicence(pool, actor, opts, now = Date.now()) {
  const email = String(opts.email || "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+$/.test(email) || email.length > 255) throw new AdminError("valid --email required");
  const devices = Number(opts.devices ?? 1);
  if (!Number.isInteger(devices) || devices < 0 || devices > 1000) throw new AdminError("bad --devices");
  const paidUntil = parseUntil(opts, now);
  const key = generateLicenceKey();
  const core = normalizeLicenceKey(key);
  return withActor(pool, actor, async (conn) => {
    await conn.query("INSERT INTO customers (email, name) VALUES (?, ?) ON DUPLICATE KEY UPDATE name = COALESCE(VALUES(name), name)", [
      email,
      opts.name || null,
    ]);
    const [[cust]] = await conn.query("SELECT id FROM customers WHERE email = ?", [email]);
    const publicId = newPublicId("lic");
    await conn.query(
      `INSERT INTO licences (public_id, customer_id, key_hash, key_hint, plan_name, devices_allowed, paid_until,
                             offline_grace_hours, check_every_minutes, note)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        publicId,
        cust.id,
        licenceKeyHash(core),
        licenceKeyHint(core),
        opts.plan || "Standard",
        devices,
        paidUntil,
        Number(opts.graceHours ?? 72),
        Number(opts.checkMinutes ?? 60),
        opts.note || null,
      ],
    );
    return { public_id: publicId, key, key_hint: licenceKeyHint(core), paid_until: paidUntil };
  });
}

/** status: active | suspended | blocked. Going back to active clears reason and message. */
export async function setStatus(pool, actor, ref, status, reasonCode = null, message = null) {
  if (!["active", "suspended", "blocked"].includes(status)) throw new AdminError("bad status");
  return withActor(pool, actor, async (conn) => {
    const lic = await findLicence(conn, ref);
    if (status === "active") {
      await conn.query("UPDATE licences SET status = 'active', reason_code = NULL, message = NULL WHERE id = ?", [lic.id]);
    } else {
      const code = await checkReason(conn, reasonCode || (status === "blocked" ? "other" : "suspended_by_admin"));
      const msg = message ? String(message).slice(0, 300) : null;
      await conn.query("UPDATE licences SET status = ?, reason_code = ?, message = ? WHERE id = ?", [status, code, msg, lic.id]);
    }
    return findLicence(conn, lic.public_id);
  });
}

export async function extend(pool, actor, ref, days, now = Date.now()) {
  const n = Number(days);
  if (!Number.isFinite(n) || n <= 0 || n > 36500) throw new AdminError("bad days");
  return withActor(pool, actor, async (conn) => {
    const lic = await findLicence(conn, ref);
    const base = lic.paid_until ? Math.max(now, new Date(lic.paid_until).getTime()) : now;
    await conn.query("UPDATE licences SET paid_until = ? WHERE id = ?", [new Date(base + n * DAY), lic.id]);
    return findLicence(conn, lic.public_id);
  });
}

export async function setUntil(pool, actor, ref, until) {
  return withActor(pool, actor, async (conn) => {
    const lic = await findLicence(conn, ref);
    const d = until === null ? null : parseUntil({ until }, Date.now());
    await conn.query("UPDATE licences SET paid_until = ? WHERE id = ?", [d, lic.id]);
    return findLicence(conn, lic.public_id);
  });
}

export async function setLicenceField(pool, actor, ref, field, value) {
  const allowed = { devices_allowed: [0, 1000], offline_grace_hours: [1, 8760], check_every_minutes: [5, 1440] };
  if (field === "plan_name") {
    return withActor(pool, actor, async (conn) => {
      const lic = await findLicence(conn, ref);
      await conn.query("UPDATE licences SET plan_name = ? WHERE id = ?", [String(value).slice(0, 60), lic.id]);
      return findLicence(conn, lic.public_id);
    });
  }
  const range = allowed[field];
  if (!range) throw new AdminError(`field ${field} cannot be set`);
  const n = Number(value);
  if (!Number.isInteger(n) || n < range[0] || n > range[1]) throw new AdminError(`${field} must be ${range[0]}–${range[1]}`);
  return withActor(pool, actor, async (conn) => {
    const lic = await findLicence(conn, ref);
    await conn.query(`UPDATE licences SET ${field} = ? WHERE id = ?`, [n, lic.id]);
    return findLicence(conn, lic.public_id);
  });
}

/** e.g. setFeatures(pool, actor, ref, { channels: false }) — only these four switches exist in YUMI 1.x. */
export async function setFeatures(pool, actor, ref, changes) {
  const names = ["chat", "channels", "automations", "skills"];
  for (const [k, v] of Object.entries(changes)) {
    if (!names.includes(k) || typeof v !== "boolean") throw new AdminError(`features: use ${names.join("|")}=on|off`);
  }
  return withActor(pool, actor, async (conn) => {
    const lic = await findLicence(conn, ref);
    const current = lic.features && typeof lic.features === "object" ? lic.features : {};
    const next = { ...current, ...changes };
    for (const k of Object.keys(next)) if (next[k] === true) delete next[k];
    await conn.query("UPDATE licences SET features = ? WHERE id = ?", [Object.keys(next).length ? JSON.stringify(next) : null, lic.id]);
    return findLicence(conn, lic.public_id);
  });
}

export async function removeDevice(pool, actor, deviceId, reasonCode = "device_removed", message = null) {
  return withActor(pool, actor, async (conn) => {
    const code = await checkReason(conn, reasonCode || "device_removed");
    const [res] = await conn.query("UPDATE devices SET status = 'removed', reason_code = ?, message = ? WHERE public_id = ?", [
      code,
      message ? String(message).slice(0, 300) : null,
      deviceId,
    ]);
    if (res.affectedRows !== 1) throw new AdminError(`no device ${deviceId}`);
  });
}

/** Undo a device removal (e.g. after a false "copied installation"). Resets the copy counter. */
export async function restoreDevice(pool, actor, deviceId) {
  return withActor(pool, actor, async (conn) => {
    const [res] = await conn.query(
      "UPDATE devices SET status = 'active', reason_code = NULL, message = NULL, copy_flags = 0, last_copy_flag_at = NULL WHERE public_id = ?",
      [deviceId],
    );
    if (res.affectedRows !== 1) throw new AdminError(`no device ${deviceId}`);
  });
}

export async function setSetting(pool, actor, name, value) {
  const names = ["support_contact", "locked_check_minutes", "warn_days", "copy_flag_limit", "offline_until_paid"];
  if (!names.includes(name)) throw new AdminError(`setting must be one of: ${names.join(", ")}`);
  return withActor(pool, actor, async (conn) => {
    await conn.query("INSERT INTO settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [
      name,
      String(value).slice(0, 500),
    ]);
    await conn.query("INSERT INTO audit_log (actor, action, detail) VALUES (?, 'setting_changed', JSON_OBJECT('name', ?, 'value', ?))", [
      actor,
      name,
      String(value).slice(0, 500),
    ]);
  });
}

/** Asks npm for the file fingerprint of yumi-ai@<version>. */
export async function npmIntegrity(version, { registry = "https://registry.npmjs.org", fetchImpl = fetch } = {}) {
  let res;
  try {
    res = await fetchImpl(`${registry.replace(/\/+$/, "")}/yumi-ai/${encodeURIComponent(version)}`, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new AdminError(`could not reach npm to check version ${version}; try again in a minute`);
  }
  if (res.status === 404) throw new AdminError(`version ${version} of yumi-ai is not on npm; publish it first`);
  const json = await res.json().catch(() => null);
  const integrity = json?.dist?.integrity;
  if (res.status !== 200 || json?.version !== version || typeof integrity !== "string" || !/^sha512-[A-Za-z0-9+/]{86}==$/.test(integrity)) {
    throw new AdminError(`npm gave an unexpected answer for version ${version} (HTTP ${res.status})`);
  }
  return integrity;
}

/** Semver order (same as YUMI's own): true when a is newer than b. */
function versionGreater(a, b) {
  const [ca, pa] = a.split(/-(.*)/s);
  const [cb, pb] = b.split(/-(.*)/s);
  const na = ca.split(".").map(Number);
  const nb = cb.split(".").map(Number);
  for (let i = 0; i < 3; i++) if (na[i] !== nb[i]) return na[i] > nb[i];
  if (pa === pb) return false;
  if (pa === undefined) return true;
  if (pb === undefined) return false;
  const xa = pa.split(".");
  const xb = pb.split(".");
  for (let i = 0; i < Math.max(xa.length, xb.length); i++) {
    const x = xa[i];
    const y = xb[i];
    if (x === y) continue;
    if (x === undefined) return false;
    if (y === undefined) return true;
    const nx = /^\d+$/.test(x);
    const ny = /^\d+$/.test(y);
    if (nx && ny) return Number(x) > Number(y);
    if (nx !== ny) return ny;
    return x > y;
  }
  return false;
}

/** Settings → YUMI AI updates. latest "" = no offer. */
export async function setUpdate(pool, actor, { latest = "", min = "", notesEn = "", notesZh = "" }, npm = {}) {
  if (latest === "" && min !== "") throw new AdminError("a minimum version needs a latest version to update to");
  if ((latest !== "" && !isYumiVersion(latest)) || (min !== "" && !isYumiVersion(min))) {
    throw new AdminError("write versions like 1.1.0 (or 1.1.0-beta.1)");
  }
  if (min !== "" && versionGreater(min, latest)) throw new AdminError("the minimum version cannot be newer than the latest version");
  const values = {
    update_latest: latest,
    update_min: min,
    update_notes_en: [...String(notesEn).trim()].slice(0, 300).join(""),
    update_notes_zh: [...String(notesZh).trim()].slice(0, 300).join(""),
    update_integrity: latest === "" ? "" : await npmIntegrity(latest, npm),
  };
  return withActor(pool, actor, async (conn) => {
    for (const [name, value] of Object.entries(values)) {
      await conn.query("INSERT INTO settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [name, value]);
      await conn.query("INSERT INTO audit_log (actor, action, detail) VALUES (?, 'setting_changed', JSON_OBJECT('name', ?, 'value', ?))", [
        actor,
        name,
        value,
      ]);
    }
  });
}

export async function showLicence(q, ref) {
  const lic = await findLicence(q, ref);
  const [[cust]] = await q.query("SELECT email, name FROM customers WHERE id = ?", [lic.customer_id]);
  const [devices] = await q.query(
    `SELECT public_id, name, os, app_version, status, reason_code, copy_flags, first_seen, last_seen, last_ip
       FROM devices WHERE licence_id = ? ORDER BY first_seen, id`,
    [lic.id],
  );
  return { licence: lic, customer: cust, devices };
}

export async function listLicences(q, { email, status } = {}) {
  const where = [];
  const args = [];
  if (email) {
    where.push("c.email = ?");
    args.push(email.toLowerCase());
  }
  if (status) {
    where.push("l.status = ?");
    args.push(status);
  }
  const [rows] = await q.query(
    `SELECT l.public_id, c.email, l.plan_name, l.status, l.reason_code, l.devices_allowed, l.paid_until,
            (SELECT COUNT(*) FROM devices d WHERE d.licence_id = l.id AND d.status = 'active') AS devices_active
       FROM licences l JOIN customers c ON c.id = l.customer_id
       ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY l.id DESC LIMIT 200`,
    args,
  );
  return rows;
}

export async function auditFor(q, ref, limit = 30) {
  if (!ref) {
    const [rows] = await q.query("SELECT at, actor, action, licence_id, device_id, detail FROM audit_log ORDER BY id DESC LIMIT ?", [limit]);
    return rows;
  }
  const lic = await findLicence(q, ref);
  const [rows] = await q.query(
    "SELECT at, actor, action, device_id, detail FROM audit_log WHERE licence_id = ? ORDER BY id DESC LIMIT ?",
    [lic.id, limit],
  );
  return rows;
}
