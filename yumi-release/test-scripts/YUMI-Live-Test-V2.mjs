// live-test.ts
import { generateKeyPairSync as generateKeyPairSync2 } from "node:crypto";
import { appendFileSync, readFileSync as readFileSync2, writeFileSync as writeFileSync2 } from "node:fs";
import { join as join2 } from "node:path";
import { createInterface } from "node:readline/promises";

// ../../../../../../home/user/yumi-licence/client/src/yumi/licence/manager.ts
import { hostname, platform, release as osRelease } from "node:os";
import { performance } from "node:perf_hooks";

// ../../../../../../home/user/yumi-licence/client/src/yumi/licence/signal.ts
import { createHash, createPrivateKey, createPublicKey, generateKeyPairSync, randomBytes, sign, verify } from "node:crypto";
var LICENCE_FEATURES = ["chat", "channels", "automations", "skills"];
var REQUEST_SIG_PREFIX = "YUMI-LIC-v1\n";
var SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
var STATUSES = /* @__PURE__ */ new Set(["active", "suspended", "blocked", "expired", "device_removed"]);
function rawToPublicKey(raw) {
  if (raw.length !== 32) throw new Error("bad key length");
  return createPublicKey({ key: Buffer.concat([SPKI_PREFIX, raw]), format: "der", type: "spki" });
}
function newDeviceKey() {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const der = publicKey.export({ format: "der", type: "spki" });
  return {
    privatePem: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    publicRaw: der.subarray(der.length - 32).toString("base64url")
  };
}
function publicRawFromPrivatePem(privatePem) {
  const der = createPublicKey(createPrivateKey(privatePem)).export({ format: "der", type: "spki" });
  return der.subarray(der.length - 32).toString("base64url");
}
function fingerprint(publicRawB64u) {
  return createHash("sha256").update(Buffer.from(publicRawB64u, "base64url")).digest("base64url");
}
function newNonce() {
  return randomBytes(24).toString("base64url");
}
function signRequest(privatePem, path, body) {
  const input = Buffer.concat([Buffer.from(`${REQUEST_SIG_PREFIX}${path}
`, "utf8"), Buffer.from(body, "utf8")]);
  return sign(null, input, createPrivateKey(privatePem)).toString("base64url");
}
var isStr = (v, max) => typeof v === "string" && v.length <= max;
var isStrOrNull = (v, max) => v === null || isStr(v, max);
var isInt = (v) => typeof v === "number" && Number.isSafeInteger(v);
function validPayload(p) {
  return p && typeof p === "object" && p.v === 1 && p.typ === "yumi-licence" && isStr(p.iss, 100) && isStr(p.lic, 40) && isStr(p.dev, 40) && isStr(p.dfp, 43) && STATUSES.has(p.status) && isStrOrNull(p.reason_code, 40) && isStrOrNull(p.message, 400) && isStrOrNull(p.support, 500) && isStr(p.plan, 60) && isInt(p.devices_allowed) && (p.paid_until === null || isInt(p.paid_until)) && isInt(p.offline_until) && isInt(p.check_every) && isInt(p.check_every_locked) && isInt(p.warn_days) && (p.features === void 0 || p.features !== null && typeof p.features === "object" && Object.values(p.features).every((x) => typeof x === "boolean")) && isInt(p.seq) && isStr(p.nonce, 64) && isInt(p.iat);
}
function verifySignal(token, trustedKeys) {
  if (typeof token !== "string" || token.length > 4096) return { ok: false, error: "malformed" };
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, error: "malformed" };
  let header;
  let payload;
  try {
    header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "malformed" };
  }
  if (!header || header.alg !== "EdDSA" || typeof header.kid !== "string") return { ok: false, error: "malformed" };
  if (!Object.prototype.hasOwnProperty.call(trustedKeys, header.kid)) return { ok: false, error: "unknown_key" };
  const sig = Buffer.from(parts[2], "base64url");
  if (sig.length !== 64) return { ok: false, error: "bad_signature" };
  let good = false;
  try {
    good = verify(null, Buffer.from(`${parts[0]}.${parts[1]}`, "ascii"), rawToPublicKey(Buffer.from(trustedKeys[header.kid], "base64url")), sig);
  } catch {
    good = false;
  }
  if (!good) return { ok: false, error: "bad_signature" };
  if (!validPayload(payload)) return { ok: false, error: "malformed" };
  return { ok: true, signal: payload };
}
function signReplace(oldPrivatePem, newPublicRaw) {
  return sign(null, Buffer.from(`${REQUEST_SIG_PREFIX}replace
${newPublicRaw}`, "utf8"), createPrivateKey(oldPrivatePem)).toString("base64url");
}

// ../../../../../../home/user/yumi-licence/client/src/yumi/licence/decide.ts
var CLOCK_TOLERANCE_S = 300;
function formatDate(unixS) {
  return new Date(unixS * 1e3).toLocaleString(void 0, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}
function decide(input) {
  const { now, state, signal } = input;
  const base = {
    support: signal?.support ?? null,
    reason_code: signal?.reason_code ?? null,
    plan: signal?.plan ?? null,
    devices_allowed: signal?.devices_allowed ?? null,
    paid_until: signal?.paid_until ?? null,
    offline_until: signal?.offline_until ?? null,
    last_ok: state?.last_ok ?? null,
    licence_id: state?.licence_id ?? null,
    device_id: state?.device_id ?? null,
    features: Object.fromEntries(LICENCE_FEATURES.map((f) => [f, signal?.features?.[f] !== false]))
  };
  const locked = (code, title, message) => ({
    ...base,
    features: Object.fromEntries(LICENCE_FEATURES.map((f) => [f, false])),
    state: "locked",
    code,
    allowed: false,
    title,
    message
  });
  if (input.invalid) {
    return locked(
      "invalid",
      "Licence data problem",
      "The licence data on this computer is damaged or was changed. Click \u201CCheck again\u201D, or enter your licence key again."
    );
  }
  if (!state || !signal) {
    return locked("not_activated", "Activate YUMI AI", "Enter your licence key to start using YUMI AI.");
  }
  if (now < Math.max(state.high_water, signal.iat) - CLOCK_TOLERANCE_S) {
    return locked(
      "clock_changed",
      "Check your computer\u2019s date and time",
      "This computer\u2019s clock was moved back. Set the correct date and time, connect to the internet, then click \u201CCheck again\u201D."
    );
  }
  switch (signal.status) {
    case "blocked":
      return locked("blocked", "YUMI AI is blocked", signal.message || "Your YUMI AI licence is blocked. Please contact support.");
    case "suspended":
      return locked("suspended", "YUMI AI is suspended", signal.message || "Your YUMI AI licence is suspended. Please contact support.");
    case "expired":
      return locked("expired", "Your YUMI AI plan has ended", signal.message || "Your YUMI AI plan has ended. Please renew to continue.");
    case "device_removed":
      return locked(
        "device_removed",
        "This computer was removed from your licence",
        signal.message || "This computer was removed from your YUMI AI licence."
      );
    default:
      break;
  }
  if (signal.paid_until !== null && now >= signal.paid_until) {
    return locked(
      "expired",
      "Your YUMI AI plan has ended",
      `Your YUMI AI plan ended on ${formatDate(signal.paid_until)}. Please renew to continue.`
    );
  }
  if (now >= signal.offline_until) {
    return locked(
      "offline_too_long",
      "Licence check needed",
      `YUMI AI could not reach the licence server since ${formatDate(state.last_ok)}. Connect to the internet, then click \u201CCheck again\u201D.`
    );
  }
  if (state.last_attempt_failed) {
    return {
      ...base,
      state: "grace",
      code: "offline",
      allowed: true,
      title: "Working offline",
      message: `YUMI AI cannot reach the licence server right now. It keeps working until ${formatDate(signal.offline_until)}.`
    };
  }
  if (signal.paid_until !== null && signal.warn_days > 0 && signal.paid_until - now <= signal.warn_days * 86400) {
    return {
      ...base,
      state: "active",
      code: "expiring_soon",
      allowed: true,
      title: "Your plan ends soon",
      message: `Your YUMI AI plan ends on ${formatDate(signal.paid_until)}. Renew to keep using YUMI AI.`
    };
  }
  return { ...base, state: "active", code: "ok", allowed: true, title: "YUMI AI is active", message: "Your licence is active." };
}

// ../../../../../../home/user/yumi-licence/client/src/yumi/licence/store.ts
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, renameSync, rmSync, statSync, unlinkSync, writeFileSync, writeSync } from "node:fs";
import { join } from "node:path";
var LOCK_STALE_MS = 6e4;
function isState(s) {
  return s && s.v === 1 && typeof s.licence_id === "string" && typeof s.device_id === "string" && typeof s.public_key === "string" && typeof s.token === "string" && Number.isSafeInteger(s.seq) && typeof s.high_water === "number" && typeof s.offset === "number" && typeof s.last_ok === "number" && typeof s.last_attempt === "number" && typeof s.last_attempt_failed === "boolean";
}
var LicenceStore = class {
  dir;
  constructor(stateDir) {
    this.dir = join(stateDir, "licence");
  }
  #ensureDir() {
    mkdirSync(this.dir, { recursive: true, mode: 448 });
  }
  #atomicWrite(name, data) {
    this.#ensureDir();
    const target = join(this.dir, name);
    const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
    writeFileSync(tmp, data, { mode: 384 });
    renameSync(tmp, target);
  }
  readState() {
    const file = join(this.dir, "state.json");
    if (!existsSync(file)) return { kind: "none" };
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      return isState(parsed) ? { kind: "ok", state: parsed } : { kind: "corrupt" };
    } catch {
      return { kind: "corrupt" };
    }
  }
  writeState(state) {
    this.#atomicWrite("state.json", `${JSON.stringify(state, null, 2)}
`);
  }
  readDeviceKey() {
    try {
      return readFileSync(join(this.dir, "device.key"), "utf8");
    } catch {
      return null;
    }
  }
  writeDeviceKey(privatePem) {
    this.#atomicWrite("device.key", privatePem);
  }
  clear() {
    for (const name of ["state.json", "device.key"]) rmSync(join(this.dir, name), { force: true });
  }
  /** Returns a release function, or null if another process holds the lock. */
  tryLock() {
    this.#ensureDir();
    const file = join(this.dir, "check.lock");
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const fd = openSync(file, "wx", 384);
        writeSync(fd, `${process.pid} ${(/* @__PURE__ */ new Date()).toISOString()}
`);
        closeSync(fd);
        return () => {
          try {
            unlinkSync(file);
          } catch {
          }
        };
      } catch (e) {
        if (e?.code !== "EEXIST") return null;
        try {
          if (Date.now() - statSync(file).mtimeMs > LOCK_STALE_MS) {
            unlinkSync(file);
            continue;
          }
        } catch {
          continue;
        }
        return null;
      }
    }
    return null;
  }
};

// ../../../../../../home/user/yumi-licence/client/src/yumi/licence/manager.ts
var NETWORK_MESSAGE = "Cannot reach the YUMI AI licence server. Check your internet connection and try again.";
var clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
var LicenceManager = class {
  #o;
  #store;
  #listeners = /* @__PURE__ */ new Set();
  #cache = null;
  #lastKey = "";
  #timer = null;
  #firstTimer = null;
  #inflight = null;
  #lastAttemptMono = Number.NEGATIVE_INFINITY;
  #jitter = 1;
  #lastHighWaterWrite = 0;
  constructor(opts) {
    const url = new URL(opts.serverUrl);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
    if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) {
      throw new Error("licence server must use https");
    }
    this.#o = {
      now: () => Date.now(),
      mono: () => performance.now(),
      fetchImpl: globalThis.fetch,
      timeoutMs: 15e3,
      tickMs: 3e4,
      random: Math.random,
      ...opts
    };
    this.#store = new LicenceStore(opts.stateDir);
  }
  get licenceDir() {
    return this.#store.dir;
  }
  // ---------- reading & deciding (no network) ----------
  #load() {
    const r = this.#store.readState();
    if (r.kind === "none") return { state: null, signal: null, invalid: false };
    if (r.kind === "corrupt") return { state: null, signal: null, invalid: true };
    const st = r.state;
    const v = verifySignal(st.token, this.#o.trustedKeys);
    let keyMatches = false;
    try {
      const pem = this.#store.readDeviceKey();
      keyMatches = pem !== null && publicRawFromPrivatePem(pem) === st.public_key;
    } catch {
      keyMatches = false;
    }
    if (!v.ok || !keyMatches || v.signal.dev !== st.device_id || v.signal.lic !== st.licence_id || v.signal.dfp !== fingerprint(st.public_key)) {
      return { state: st, signal: null, invalid: true };
    }
    return { state: st, signal: v.signal, invalid: false };
  }
  #emit(view) {
    const key = `${view.state}|${view.code}|${view.message}`;
    if (key === this.#lastKey) return;
    this.#lastKey = key;
    for (const fn of this.#listeners) {
      try {
        fn(view);
      } catch {
      }
    }
  }
  #evaluate() {
    const l = this.#load();
    const localNow = this.#o.now() / 1e3;
    const now = localNow + (l.state?.offset ?? 0);
    const view = decide({ now, state: l.state, signal: l.signal, invalid: l.invalid });
    if (l.state && l.signal && view.code !== "clock_changed" && now > l.state.high_water + 60 && now - this.#lastHighWaterWrite >= 300) {
      const release = this.#store.tryLock();
      if (release) {
        try {
          const fresh = this.#store.readState();
          if (fresh.kind === "ok" && fresh.state.token === l.state.token && now > fresh.state.high_water) {
            fresh.state.high_water = Math.floor(now);
            this.#store.writeState(fresh.state);
            this.#lastHighWaterWrite = now;
          }
        } catch {
        } finally {
          release();
        }
      }
    }
    this.#cache = { view, at: this.#o.mono() };
    this.#emit(view);
    return view;
  }
  /** Fresh decision (reads disk). */
  status() {
    return this.#evaluate();
  }
  /** Fast decision for hot paths (cached up to 5 s). */
  current() {
    if (this.#cache && this.#o.mono() - this.#cache.at < 5e3) return this.#cache.view;
    return this.#evaluate();
  }
  isAllowed() {
    return this.current().allowed;
  }
  onChange(fn) {
    this.#listeners.add(fn);
    return () => this.#listeners.delete(fn);
  }
  // ---------- timers ----------
  #intervalS(view, signal) {
    if (!signal) return 300;
    if (!view.allowed || view.code === "offline") return clamp(signal.check_every_locked, 60, 3600);
    return clamp(signal.check_every, 300, 86400) * this.#jitter;
  }
  #tick = () => {
    const view = this.#evaluate();
    const l = this.#load();
    if (!l.state) return;
    if (this.#o.mono() - this.#lastAttemptMono >= this.#intervalS(view, l.signal) * 1e3) {
      void this.checkNow().catch(() => {
      });
    }
  };
  start() {
    if (this.#timer) return;
    this.#evaluate();
    this.#timer = setInterval(this.#tick, this.#o.tickMs);
    this.#timer.unref?.();
    this.#firstTimer = setTimeout(this.#tick, 2e3);
    this.#firstTimer.unref?.();
  }
  stop() {
    if (this.#timer) clearInterval(this.#timer);
    if (this.#firstTimer) clearTimeout(this.#firstTimer);
    this.#timer = null;
    this.#firstTimer = null;
  }
  // ---------- network ----------
  async #request(path, body, privatePem) {
    try {
      const res = await this.#o.fetchImpl(new URL(path, this.#o.serverUrl), {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-yumi-signature": signRequest(privatePem, path, body),
          "user-agent": `yumi-ai/${this.#o.appVersion}`
        },
        body,
        redirect: "error",
        signal: AbortSignal.timeout(this.#o.timeoutMs)
      });
      const text = (await res.text()).slice(0, 16384);
      let json = null;
      try {
        json = JSON.parse(text);
      } catch {
      }
      return { reached: true, status: res.status, json };
    } catch {
      return { reached: false, status: 0, json: null };
    }
  }
  #verifyAnswer(res, nonce, publicRaw) {
    if (res.status !== 200 || typeof res.json?.token !== "string") return null;
    const v = verifySignal(res.json.token, this.#o.trustedKeys);
    if (!v.ok || v.signal.nonce !== nonce || v.signal.dfp !== fingerprint(publicRaw)) return null;
    return v.signal;
  }
  /** Check in with the licence server now (single-flight). */
  checkNow() {
    if (!this.#inflight) {
      this.#inflight = this.#doCheck().finally(() => {
        this.#inflight = null;
      });
    }
    return this.#inflight;
  }
  async #doCheck() {
    this.#lastAttemptMono = this.#o.mono();
    this.#jitter = 0.9 + this.#o.random() * 0.2;
    const release = this.#store.tryLock();
    if (!release) return this.#evaluate();
    try {
      const r = this.#store.readState();
      const pem = this.#store.readDeviceKey();
      if (r.kind !== "ok" || !pem) return this.#evaluate();
      const st = r.state;
      const nonce = newNonce();
      const body = JSON.stringify({ device_id: st.device_id, last_seq: st.seq, nonce, app_version: this.#o.appVersion });
      const res = await this.#request("/v1/refresh", body, pem);
      const localNow = this.#o.now() / 1e3;
      const signal = this.#verifyAnswer(res, nonce, st.public_key);
      if (signal && signal.dev === st.device_id && signal.lic === st.licence_id) {
        st.token = res.json.token;
        st.seq = signal.seq;
        st.offset = signal.iat - localNow;
        st.high_water = signal.iat;
        st.last_ok = signal.iat;
        st.last_attempt = signal.iat;
        st.last_attempt_failed = false;
        st.last_error = null;
      } else {
        st.last_attempt = Math.floor(localNow + st.offset);
        st.last_attempt_failed = true;
        st.last_error = !res.reached ? "network" : res.status === 200 ? "untrusted_response" : String(res.json?.error ?? `http_${res.status}`).slice(0, 40);
      }
      this.#store.writeState(st);
      return this.#evaluate();
    } finally {
      release();
    }
  }
  /** `yumi activate <key>` and the dashboard activation box. */
  async activate(licenceKey) {
    let release = null;
    for (let i = 0; i < 20 && !release; i++) {
      release = this.#store.tryLock();
      if (!release) await new Promise((r) => setTimeout(r, 250));
    }
    if (!release) return { ok: false, error: "busy", message: "A licence check is running. Try again in a minute.", view: this.#evaluate() };
    try {
      const old = this.#store.readState();
      const oldPem = this.#store.readDeviceKey();
      const { privatePem, publicRaw } = newDeviceKey();
      const nonce = newNonce();
      const payload = {
        licence_key: String(licenceKey ?? "").slice(0, 64),
        device_public_key: publicRaw,
        device_name: hostname().slice(0, 120),
        os: `${platform()} ${osRelease()}`.slice(0, 60),
        app_version: this.#o.appVersion,
        nonce
      };
      if (old.kind === "ok" && oldPem) {
        try {
          payload.replaces = { device_id: old.state.device_id, sig: signReplace(oldPem, publicRaw) };
        } catch {
        }
      }
      const body = JSON.stringify(payload);
      const res = await this.#request("/v1/activate", body, privatePem);
      if (!res.reached) return { ok: false, error: "network", message: NETWORK_MESSAGE, view: this.#evaluate() };
      const signal = this.#verifyAnswer(res, nonce, publicRaw);
      if (!signal) {
        const error = res.status === 200 ? "untrusted_response" : String(res.json?.error ?? `http_${res.status}`).slice(0, 40);
        const message = res.status === 200 ? "The licence server answer could not be verified." : typeof res.json?.message === "string" ? res.json.message.slice(0, 300) : "Activation failed. Please try again or contact support.";
        return { ok: false, error, message, view: this.#evaluate() };
      }
      const localNow = this.#o.now() / 1e3;
      this.#store.writeDeviceKey(privatePem);
      this.#store.writeState({
        v: 1,
        licence_id: signal.lic,
        device_id: signal.dev,
        public_key: publicRaw,
        token: res.json.token,
        seq: signal.seq,
        high_water: signal.iat,
        offset: signal.iat - localNow,
        last_ok: signal.iat,
        last_attempt: signal.iat,
        last_attempt_failed: false,
        last_error: null
      });
      this.#lastAttemptMono = this.#o.mono();
      const view = this.#evaluate();
      return { ok: view.allowed, error: view.allowed ? void 0 : view.code, message: view.message, view };
    } finally {
      release();
    }
  }
  /** `yumi licence deactivate`: frees this computer's seat. */
  async deactivate() {
    const r = this.#store.readState();
    const pem = this.#store.readDeviceKey();
    let told = false;
    if (r.kind === "ok" && pem) {
      const res = await this.#request("/v1/deactivate", JSON.stringify({ device_id: r.state.device_id, nonce: newNonce() }), pem);
      told = res.status === 200 && res.json?.ok === true;
    }
    this.#store.clear();
    this.#evaluate();
    return told ? { ok: true, message: "YUMI AI was deactivated on this computer. The device seat is free again." } : {
      ok: false,
      message: "YUMI AI was deactivated on this computer, but the licence server could not be told. Ask support to remove this device if the seat is still in use."
    };
  }
};

// live-test.ts
var SERVER = process.env.YUMI_LIVE_SERVER || "https://licence.yumiservices.com";
var K1 = process.env.YUMI_K1 || "";
var KEY = process.env.YUMI_TEST_KEY || "";
var RUN = process.env.YUMI_RUN_DIR || "";
var LOG = join2(RUN, "report.log");
var results = [];
function out(line) {
  console.log(line);
  appendFileSync(LOG, line + "\n");
}
function rec(name, pass, detail = "") {
  results.push({ name, pass, detail });
  out(`${pass ? "[PASS]" : "[FAIL]"} ${name}${detail ? " - " + detail : ""}`);
}
var rl = createInterface({ input: process.stdin, output: process.stdout });
async function pause(msg) {
  out("");
  out(`>>> ${msg}`);
  out("    Then press Enter here.");
  await rl.question("");
}
var fmt = (s) => s ? new Date(s * 1e3).toISOString().replace(".000Z", "Z") : "no end";
async function main() {
  out(`== V2 live test ${(/* @__PURE__ */ new Date()).toISOString()} | server ${SERVER} | isolated folder ${RUN} ==`);
  if (!K1 || !KEY || !RUN) {
    rec("inputs present", false, "missing k1 / test key / run folder");
    return;
  }
  try {
    const h = await fetch(`${SERVER}/v1/health`, { signal: AbortSignal.timeout(15e3) });
    const j = await h.json();
    rec("1 licence server reachable over HTTPS", h.status === 200 && j.ok === true, `HTTP ${h.status}`);
  } catch (e2) {
    rec("1 licence server reachable over HTTPS", false, String(e2?.cause?.code || e2?.message || e2));
    return;
  }
  const stateDir = join2(RUN, "state");
  const m = new LicenceManager({ stateDir, serverUrl: SERVER, trustedKeys: { k1: K1 }, appVersion: "1.0.0-livetest" });
  const a = await m.activate(KEY);
  if (!a.ok) {
    const why = a.error === "untrusted_response" ? "the server answered but its signature does not match the k1 key -> re-copy the k1 line from Settings" : `${a.error}: ${a.message}`;
    rec("2 activate test licence (signature checked with your k1)", false, why);
    return;
  }
  rec(
    "2 activate test licence (signature checked with your k1)",
    true,
    `plan=${a.view.plan}, computers allowed=${a.view.devices_allowed}, paid until=${fmt(a.view.paid_until)}, support="${a.view.support}"`
  );
  const der = generateKeyPairSync2("ed25519").publicKey.export({ format: "der", type: "spki" });
  const otherKey = der.subarray(der.length - 32).toString("base64url");
  const other = new LicenceManager({ stateDir, serverUrl: SERVER, trustedKeys: { k1: otherKey }, appVersion: "x" });
  rec("3 answers signed by any other key are refused", other.status().code === "invalid");
  await pause('In the admin panel: open the TEST licence -> "On / off" -> Set to "Suspended", reason "Payment overdue" -> Apply.');
  const s = await m.checkNow();
  rec("4 admin suspends -> YUMI locked with your reason", s.code === "suspended", `title="${s.title}", message="${s.message}"`);
  await pause('Now: "On / off" -> Set to "Blocked", reason "Other", own message: Test block from admin -> Apply.');
  const b = await m.checkNow();
  rec("5 admin blocks with own message -> shown exactly", b.code === "blocked" && b.message === "Test block from admin", `message="${b.message}"`);
  await pause('Now: "On / off" -> Set to "On (active)" -> Apply.');
  const o = await m.checkNow();
  rec("6 admin turns it on -> YUMI works again", o.allowed === true && (o.code === "ok" || o.code === "expiring_soon"), `code=${o.code}`);
  await pause(`Now: "Paid until" -> pick YESTERDAY's date -> Set date.`);
  const e = await m.checkNow();
  rec("7 paid-until passed -> YUMI stops (plan ended)", e.code === "expired", `message="${e.message}"`);
  await pause('Now: "Paid until" -> click "+ 30 days".');
  const r = await m.checkNow();
  rec("8 renewed -> YUMI works again", r.allowed === true, `paid until=${fmt(r.paid_until)}`);
  const file = join2(stateDir, "licence", "state.json");
  const st = JSON.parse(readFileSync2(file, "utf8"));
  const parts = st.token.split(".");
  const p = JSON.parse(Buffer.from(parts[1], "base64url").toString());
  p.paid_until = 4102444800;
  writeFileSync2(file, JSON.stringify({ ...st, token: `${parts[0]}.${Buffer.from(JSON.stringify(p)).toString("base64url")}.${parts[2]}` }));
  const t = m.status();
  rec("9 edited licence file -> locked", t.code === "invalid");
  rec("10 next check repairs it from the server", (await m.checkNow()).allowed === true);
  const off = new LicenceManager({ stateDir, serverUrl: SERVER, trustedKeys: { k1: K1 }, appVersion: "x", fetchImpl: () => Promise.reject(new TypeError("offline")) });
  const g = await off.checkNow();
  rec("11 no internet -> still works, offline banner", g.allowed === true && g.code === "offline", g.message);
  await m.checkNow();
  const d = await m.deactivate();
  rec("12 deactivate -> seat freed (admin panel shows 'deactivated')", d.ok, d.message);
}
main().catch((e) => rec("unexpected error", false, String(e?.stack || e))).finally(() => {
  const fails = results.filter((x) => !x.pass).length;
  out("");
  out(`=== V2 RESULT: ${results.length - fails}/${results.length} PASS${fails ? ` - ${fails} FAILED` : ""} ===`);
  out(`Report: ${LOG}`);
  rl.close();
  process.exitCode = fails ? 1 : 0;
});
