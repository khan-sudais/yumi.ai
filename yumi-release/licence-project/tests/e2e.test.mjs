// End-to-end tests: real MySQL + real licence API + the real YUMI licence module.
// Run:  node --import ./tests/register.mjs --test tests/e2e.test.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { generateKeyPairSync, randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

import * as A from "../server/src/admin-lib.mjs";
import { createLicenceApp } from "../server/src/app.mjs";
import { createPool } from "../server/src/db.mjs";
import { signJws } from "../server/src/util.mjs";
import { LicenceLockedError, assertLicenceAllowed, setLicenceManagerForTests } from "../client/src/yumi/licence/index.ts";
import { LicenceManager } from "../client/src/yumi/licence/manager.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DB = "yumi_licence_test";
const SOCKET = "/var/run/mysqld/mysqld.sock";
const API_PW = randomBytes(18).toString("base64url");
const ADMIN_PW = randomBytes(18).toString("base64url");
const DAY = 86400;

const mysqlRoot = (sql, db) => execFileSync("mysql", ["-uroot", ...(db ? [db] : [])], { input: sql, stdio: ["pipe", "pipe", "pipe"] });

// ---------- shared fixtures ----------
const work = mkdtempSync(join(tmpdir(), "yumi-lic-e2e-"));
const { privateKey: signKey, publicKey: signPub } = generateKeyPairSync("ed25519");
const pubRaw = (() => {
  const der = signPub.export({ format: "der", type: "spki" });
  return der.subarray(der.length - 32).toString("base64url");
})();
const attacker = generateKeyPairSync("ed25519").privateKey;
const TRUSTED = Object.freeze({ k1: pubRaw });

const clock = { wall: Date.now(), mono: 1_000_000 };
const advance = (sec) => {
  clock.wall += sec * 1000;
  clock.mono += sec * 1000;
};
const net = { up: true, fake: null };
let apiPool;
let adminPool;
let server;
let baseUrl;

const netFetch = async (url, init) => {
  if (!net.up) throw new TypeError("fetch failed");
  if (net.fake) return net.fake(url, init);
  return fetch(url, init);
};

function client(name, extra = {}) {
  const dir = join(work, name);
  const skew = { s: 0 };
  const m = new LicenceManager({
    stateDir: dir,
    serverUrl: baseUrl,
    trustedKeys: TRUSTED,
    appVersion: "1.0.0-test",
    now: () => clock.wall + skew.s * 1000,
    mono: () => clock.mono,
    fetchImpl: netFetch,
    timeoutMs: 5000,
    random: () => 0.5,
    ...extra,
  });
  m.skew = skew;
  m.dir = dir;
  return m;
}

const stateFile = (c) => join(c.dir, "licence", "state.json");
const readState = (c) => JSON.parse(readFileSync(stateFile(c), "utf8"));
const writeState = (c, s) => writeFileSync(stateFile(c), JSON.stringify(s));
const auditCount = async (action) => (await adminPool.query("SELECT COUNT(*) AS n FROM audit_log WHERE action = ?", [action]))[0][0].n;
const deviceRow = async (publicId) => (await adminPool.query("SELECT * FROM devices WHERE public_id = ?", [publicId]))[0][0];
const ADMIN = "admin-test";

before(async () => {
  mysqlRoot(
    `DROP DATABASE IF EXISTS ${DB}; CREATE DATABASE ${DB} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
     DROP USER IF EXISTS 'yumi_api_t'@'localhost'; DROP USER IF EXISTS 'yumi_admin_t'@'localhost';`,
  );
  mysqlRoot(readFileSync(join(ROOT, "server/schema.sql"), "utf8"), DB);
  const users = readFileSync(join(ROOT, "server/db-users.sql"), "utf8")
    .replaceAll("__DB__", DB)
    .replaceAll("'yumi_api'@", "'yumi_api_t'@")
    .replaceAll("'yumi_admin'@", "'yumi_admin_t'@")
    .replaceAll("__API_PASSWORD__", API_PW)
    .replaceAll("__ADMIN_PASSWORD__", ADMIN_PW);
  mysqlRoot(users);
  apiPool = createPool({ socketPath: SOCKET, user: "yumi_api_t", password: API_PW, database: DB });
  adminPool = createPool({ socketPath: SOCKET, user: "yumi_admin_t", password: ADMIN_PW, database: DB });
  server = createLicenceApp({ pool: apiPool, signer: { privateKey: signKey, kid: "k1" }, log: process.env.E2E_DEBUG ? console : { error() {} } });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((r) => server.close(r));
  await apiPool.end();
  await adminPool.end();
  rmSync(work, { recursive: true, force: true });
  mysqlRoot(`DROP DATABASE IF EXISTS ${DB}; DROP USER IF EXISTS 'yumi_api_t'@'localhost'; DROP USER IF EXISTS 'yumi_admin_t'@'localhost';`);
});

const post = (path, body, headers = {}) =>
  fetch(baseUrl + path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body });

let KEY;
let LIC;
let c1;
let c2;

describe("A. server hardening", () => {
  test("health, unknown path, wrong method, wrong type, big body, bad json", async () => {
    assert.equal((await fetch(`${baseUrl}/v1/health`)).status, 200);
    assert.equal((await fetch(`${baseUrl}/nope`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/v1/activate`)).status, 405);
    assert.equal((await post("/v1/activate", "{}", { "content-type": "text/plain" })).status, 415);
    assert.equal((await post("/v1/activate", JSON.stringify({ x: "a".repeat(10_000) }))).status, 413);
    assert.equal((await post("/v1/activate", "{nope")).status, 400);
    assert.equal((await post("/v1/refresh", JSON.stringify({ device_id: "dev_x", last_seq: 1, nonce: "x" }))).status, 400);
  });
});

describe("B. activation and device limit", () => {
  test("admin CLI creates a licence (key shown once, only its hash stored)", () => {
    const out = execFileSync(
      process.execPath,
      [join(ROOT, "server/admin.mjs"), "create", "--email", "Buyer@Example.com", "--name", "Test Buyer", "--devices", "1", "--days", "30"],
      { env: { ...process.env, DB_SOCKET: SOCKET, DB_USER: "yumi_admin_t", DB_PASSWORD: ADMIN_PW, DB_NAME: DB }, encoding: "utf8" },
    );
    KEY = out.match(/KEY \(shown once.*\): (YUMI-[0-9A-Z-]+)/)[1];
    LIC = out.match(/licence (lic_[0-9a-z]+)/)[1];
    assert.match(KEY, /^YUMI-[0-9A-HJKMNP-TV-Z]{5}(-[0-9A-HJKMNP-TV-Z]{5}){3}$/);
    const dump = execFileSync("mysqldump", ["-uroot", DB, "licences"], { encoding: "utf8" });
    assert.ok(!dump.includes(KEY.slice(5, 10) + KEY.slice(11, 16)), "plain key must not be stored");
  });

  test("first computer activates; files are private", async () => {
    c1 = client("pc1");
    assert.equal(c1.status().code, "not_activated");
    const r = await c1.activate(KEY.toLowerCase().replaceAll("-", " "));
    assert.equal(r.ok, true, r.message);
    assert.equal(r.view.code, "ok");
    assert.equal(r.view.plan, "Standard");
    if (process.platform !== "win32") {
      assert.equal(statSync(join(c1.dir, "licence/device.key")).mode & 0o777, 0o600);
      assert.equal(statSync(join(c1.dir, "licence/state.json")).mode & 0o777, 0o600);
    }
  });

  test("wrong key is refused with a clear message", async () => {
    const r = await client("pc-wrong").activate("YUMI-AAAAA-BBBBB-CCCCC-DDDDD");
    assert.equal(r.ok, false);
    assert.equal(r.error, "invalid_key");
    assert.match(r.message, /not valid/);
  });

  test("second computer refused while devices_allowed = 1", async () => {
    c2 = client("pc2");
    const r = await c2.activate(KEY);
    assert.equal(r.ok, false);
    assert.equal(r.error, "device_limit");
    assert.match(r.message, /1 of 1/);
  });

  test("admin allows 2 devices → second computer activates", async () => {
    await A.setLicenceField(adminPool, ADMIN, LIC, "devices_allowed", 2);
    const r = await c2.activate(KEY);
    assert.equal(r.ok, true, r.message);
  });

  test("re-activating the same computer does not use an extra seat", async () => {
    const oldDev = readState(c2).device_id;
    const r = await c2.activate(KEY);
    assert.equal(r.ok, true, r.message);
    assert.notEqual(readState(c2).device_id, oldDev);
    assert.equal((await deviceRow(oldDev)).status, "deactivated");
    const { devices } = await A.showLicence(adminPool, LIC);
    assert.equal(devices.filter((d) => d.status === "active").length, 2);
  });

  test("two checks at the same moment do not look like a copied install", async () => {
    const before = await auditCount("possible_copy");
    await Promise.all([c1.checkNow(), c1.checkNow(), c1.checkNow()]);
    assert.equal(await auditCount("possible_copy"), before);
  });
});

describe("C. stop / start from the admin side", () => {
  test("suspend (payment overdue) → YUMI locks with that reason; gate refuses chat", async () => {
    await A.setStatus(adminPool, ADMIN, LIC, "suspended", "payment_overdue");
    const v = await c1.checkNow();
    assert.equal(v.state, "locked");
    assert.equal(v.code, "suspended");
    assert.equal(v.reason_code, "payment_overdue");
    assert.match(v.message, /payment is overdue/);
    setLicenceManagerForTests(c1);
    assert.throws(() => assertLicenceAllowed("chat"), (e) => e instanceof LicenceLockedError && e.view.code === "suspended");
    setLicenceManagerForTests(null);
  });

  test("allow → YUMI works again", async () => {
    await A.setStatus(adminPool, ADMIN, LIC, "active");
    const v = await c1.checkNow();
    assert.equal(v.code, "ok");
    assert.equal(v.allowed, true);
  });

  test("block with a custom message → shown exactly", async () => {
    await A.setStatus(adminPool, ADMIN, LIC, "blocked", "other", "Please call us on +00 000 to reactivate.");
    const v = await c1.checkNow();
    assert.equal(v.code, "blocked");
    assert.equal(v.message, "Please call us on +00 000 to reactivate.");
    await A.setStatus(adminPool, ADMIN, LIC, "active");
    assert.equal((await c1.checkNow()).code, "ok");
  });

  test("timers: block seen at the next hourly check, unblock within 5 minutes — no restart", async () => {
    const m = client("pc1", { tickMs: 20 });
    m.start();
    const changed = (want) =>
      new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error(`no change to ${want}`)), 4000);
        const off = m.onChange((v) => {
          if (v.code === want) {
            clearTimeout(t);
            off();
            resolve(v);
          }
        });
      });
    await new Promise((r) => setTimeout(r, 2200)); // first check after start
    await A.setStatus(adminPool, ADMIN, LIC, "suspended", "payment_overdue");
    advance(30 * 60);
    await new Promise((r) => setTimeout(r, 200));
    assert.equal(m.current().code, "ok", "not yet: hourly check not due after 30 min");
    const locked = changed("suspended");
    advance(35 * 60);
    await locked;
    await A.setStatus(adminPool, ADMIN, LIC, "active");
    const open = changed("ok");
    advance(5 * 60 + 5);
    await open;
    m.stop();
  });

  test("plan switches: admin turns off channels only → channels refused, chat still works", async () => {
    await A.setFeatures(adminPool, ADMIN, LIC, { channels: false });
    const v = await c1.checkNow();
    assert.equal(v.allowed, true);
    assert.equal(v.features.channels, false);
    setLicenceManagerForTests(c1);
    assert.throws(() => assertLicenceAllowed("channels"), /does not include messaging channels/);
    assert.doesNotThrow(() => assertLicenceAllowed("chat"));
    setLicenceManagerForTests(null);
    await A.setFeatures(adminPool, ADMIN, LIC, { channels: true });
    assert.equal((await c1.checkNow()).features.channels, true);
  });

  test("support contact from settings reaches YUMI", async () => {
    await A.setSetting(adminPool, ADMIN, "support_contact", "WeChat: yumi-support");
    assert.equal((await c1.checkNow()).support, "WeChat: yumi-support");
  });
});

describe("D. time rules (works offline)", () => {
  test("paid-until date stops YUMI by itself with no internet", async () => {
    await A.setUntil(adminPool, ADMIN, LIC, new Date(Date.now() + 2 * DAY * 1000).toISOString());
    assert.equal((await c1.checkNow()).code, "expiring_soon");
    net.up = false;
    c1.skew.s = 2 * DAY + 120; // two days later, still offline
    const v = c1.status();
    assert.equal(v.code, "expired");
    assert.equal(v.allowed, false);
  });

  test("renewal reaches YUMI at the next check", async () => {
    await A.extend(adminPool, ADMIN, LIC, 30);
    net.up = true;
    c1.skew.s = 0;
    const v = await c1.checkNow();
    assert.equal(v.code, "ok");
  });

  test("offline with a paid period: keeps working until the paid-until date (default rule)", async () => {
    net.up = true;
    c1.skew.s = 0;
    assert.equal((await c1.checkNow()).code, "ok");
    net.up = false;
    const g = await c1.checkNow();
    assert.equal(g.code, "offline");
    c1.skew.s = 20 * DAY;
    assert.equal(c1.status().code, "offline", "20 days without the server, still inside the paid 30 days");
    c1.skew.s = 40 * DAY;
    assert.equal(c1.status().code, "expired", "stops on the paid-until date even offline");
    c1.skew.s = 0;
    net.up = true;
    assert.equal((await c1.checkNow()).code, "ok");
  });

  test("offline: works with a banner, then locks after the grace period, unlocks when online", async () => {
    await A.setSetting(adminPool, ADMIN, "offline_until_paid", "0"); // old rule: offline hours only
    assert.equal((await c1.checkNow()).code, "ok");
    net.up = false;
    c1.skew.s = 2 * 3600;
    const g = await c1.checkNow();
    assert.equal(g.state, "grace");
    assert.equal(g.code, "offline");
    assert.equal(g.allowed, true);
    c1.skew.s = 73 * 3600;
    const l = c1.status();
    assert.equal(l.code, "offline_too_long");
    assert.equal(l.allowed, false);
    net.up = true;
    assert.equal((await c1.checkNow()).code, "ok");
    c1.skew.s = 0;
    await c1.checkNow();
    await A.setSetting(adminPool, ADMIN, "offline_until_paid", "1");
  });

  test("moving the clock back is detected; an online check fixes it", async () => {
    c1.skew.s = -DAY;
    assert.equal(c1.status().code, "clock_changed");
    assert.equal((await c1.checkNow()).code, "ok", "server time corrects the clock");
    c1.skew.s = 0;
    await c1.checkNow();
  });

  test("server-side expiry (paid-until in the past)", async () => {
    await A.setUntil(adminPool, ADMIN, LIC, "2020-01-01");
    const v = await c1.checkNow();
    assert.equal(v.code, "expired");
    await A.extend(adminPool, ADMIN, LIC, 30);
    assert.equal((await c1.checkNow()).code, "ok");
  });
});

describe("E. tampering and attacks", () => {
  test("editing the saved licence (e.g. paid-until) breaks the signature → locked", async () => {
    const s = readState(c1);
    const good = s.token;
    const [h, p, sig] = good.split(".");
    const payload = JSON.parse(Buffer.from(p, "base64url").toString());
    payload.paid_until = 4102444800;
    payload.status = "active";
    s.token = `${h}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.${sig}`;
    writeState(c1, s);
    assert.equal(c1.status().code, "invalid");
    assert.equal((await c1.checkNow()).code, "ok", "a real check repairs it");
  });

  test("a token signed by anyone else's key (fake server) is never accepted", async () => {
    const before = readState(c1).token;
    net.fake = async (_url, init) => {
      const req = JSON.parse(init.body);
      const forged = signJws(
        { ...JSON.parse(Buffer.from(before.split(".")[1], "base64url")), nonce: req.nonce, paid_until: null, iat: Math.floor(clock.wall / 1000) },
        attacker,
        "k1",
      );
      return new Response(JSON.stringify({ token: forged }), { status: 200, headers: { "content-type": "application/json" } });
    };
    const v = await c1.checkNow();
    net.fake = null;
    assert.equal(v.code, "offline", "treated as 'server not reachable', nothing unlocked");
    assert.equal(readState(c1).token, before);
    assert.equal(readState(c1).last_error, "untrusted_response");
    await c1.checkNow();
  });

  test("replaying an old genuine answer is rejected (nonce)", async () => {
    const old = readState(c1).token;
    await A.setStatus(adminPool, ADMIN, LIC, "suspended", "payment_overdue");
    net.fake = async () => new Response(JSON.stringify({ token: old }), { status: 200, headers: { "content-type": "application/json" } });
    const v = await c1.checkNow();
    net.fake = null;
    assert.equal(v.code, "offline");
    assert.equal((await c1.checkNow()).code, "suspended", "the real answer wins");
    await A.setStatus(adminPool, ADMIN, LIC, "active");
    assert.equal((await c1.checkNow()).code, "ok");
  });

  test("server errors / rejected requests never unlock or change the saved licence", async () => {
    const before = readState(c1).token;
    net.fake = async () => new Response(JSON.stringify({ error: "bad_signature" }), { status: 401 });
    const v = await c1.checkNow();
    net.fake = null;
    assert.equal(v.code, "offline");
    assert.equal(readState(c1).token, before);
    await c1.checkNow();
  });

  test("swapping the device key file → locked", async () => {
    const keyFile = join(c1.dir, "licence/device.key");
    const real = readFileSync(keyFile, "utf8");
    writeFileSync(keyFile, generateKeyPairSync("ed25519").privateKey.export({ format: "pem", type: "pkcs8" }));
    assert.equal(c1.status().code, "invalid");
    writeFileSync(keyFile, real);
    assert.equal(c1.status().allowed, true);
  });

  test("deleting the licence files → not activated (locked)", async () => {
    const tmp = client("pc-empty");
    assert.equal(tmp.status().allowed, false);
    setLicenceManagerForTests(tmp);
    assert.throws(() => assertLicenceAllowed("channels"), LicenceLockedError);
    setLicenceManagerForTests(null);
  });

  test("a YUMI build without the real public key fails closed", async () => {
    const noKeys = client("pc1", { trustedKeys: {} });
    assert.equal(noKeys.status().code, "invalid");
    assert.throws(() => new LicenceManager({ stateDir: work, serverUrl: "http://licence.example.com", trustedKeys: TRUSTED, appVersion: "x" }), /https/);
  });

  test("copying the whole installation to another computer is detected and stopped", async () => {
    const c3 = client("pc3-copy");
    cpSync(join(c1.dir, "licence"), join(c3.dir, "licence"), { recursive: true });
    const devId = readState(c1).device_id;
    let last1;
    let last3;
    for (let i = 0; i < 4; i++) {
      last1 = await c1.checkNow();
      last3 = await c3.checkNow();
    }
    assert.equal(last1.code, "device_removed");
    assert.equal(last3.code, "device_removed");
    assert.equal(last3.reason_code, "device_copied");
    assert.equal((await deviceRow(devId)).reason_code, "device_copied");
    rmSync(c3.dir, { recursive: true, force: true });
    await A.restoreDevice(adminPool, ADMIN, devId);
    assert.equal((await c1.checkNow()).code, "ok", "admin restores the real computer");
  });
});

describe("F. admin device control, deactivation, audit, DB permissions", () => {
  test("admin removes a computer → locked with reason; customer can re-activate if a seat is free", async () => {
    const dev = readState(c2).device_id;
    await A.removeDevice(adminPool, ADMIN, dev, "device_removed");
    const v = await c2.checkNow();
    assert.equal(v.code, "device_removed");
    const r = await c2.activate(KEY);
    assert.equal(r.ok, true, r.message);
  });

  test("customer deactivates → seat freed for another computer", async () => {
    const pc4 = client("pc4");
    assert.equal((await pc4.activate(KEY)).error, "device_limit");
    const d = await c2.deactivate();
    assert.equal(d.ok, true);
    assert.equal(existsSync(join(c2.dir, "licence/state.json")), false);
    assert.equal((await pc4.activate(KEY)).ok, true);
  });

  test("every admin change is in the audit log with who did it", async () => {
    const [rows] = await adminPool.query("SELECT actor, action FROM audit_log");
    const actions = new Set(rows.map((r) => r.action));
    for (const a of ["licence_created", "licence_changed", "device_changed", "device_activated", "possible_copy", "setting_changed"]) {
      assert.ok(actions.has(a), `missing ${a}`);
    }
    assert.ok(rows.some((r) => r.actor === ADMIN && r.action === "licence_changed"));
    assert.ok(rows.some((r) => r.actor.startsWith("admin-cli:") && r.action === "licence_created"));
  });

  test("hand edits in MySQL (like phpMyAdmin) are logged too", async () => {
    await adminPool.query("UPDATE licences SET devices_allowed = 3 WHERE public_id = ?", [LIC]);
    const [[row]] = await adminPool.query("SELECT actor FROM audit_log WHERE action = 'licence_changed' ORDER BY id DESC LIMIT 1");
    assert.match(row.actor, /yumi_admin_t@localhost/);
  });

  test("API database user cannot change licences or erase history", async () => {
    await assert.rejects(apiPool.query("UPDATE licences SET status = 'active'"), /denied/);
    await assert.rejects(apiPool.query("DELETE FROM audit_log"), /denied/);
    await assert.rejects(adminPool.query("DELETE FROM audit_log"), /denied/);
  });
});

describe("H. YUMI AI updates (same protocol as the PHP edition)", () => {
  const INT = `sha512-${Buffer.alloc(64, 7).toString("base64")}`;
  const npm = {
    registry: "https://npm.test",
    fetchImpl: async (url) =>
      url.endsWith("/yumi-ai/1.1.0")
        ? new Response(JSON.stringify({ name: "yumi-ai", version: "1.1.0", dist: { integrity: INT } }), { status: 200 })
        : new Response('{"error":"Not found"}', { status: 404 }),
  };
  let cU;
  before(async () => {
    const r = await A.createLicence(adminPool, ADMIN, { email: "upd@example.com", devices: "2", days: "30" });
    cU = client("pc-upd-node", { appVersion: "1.0.0" });
    assert.equal((await cU.activate(r.key)).ok, true);
  });

  test("offer reaches YUMI with npm's fingerprint; minimum locks an older YUMI only when online", async () => {
    await A.setUpdate(adminPool, ADMIN, { latest: "1.1.0", notesEn: "New", notesZh: "新" }, npm);
    let v = await cU.checkNow();
    assert.equal(v.code, "ok");
    assert.deepEqual(v.update, { current: "1.0.0", latest: "1.1.0", integrity: INT, min: null, notes_en: "New", notes_zh: "新", available: true, required: false });
    await A.setUpdate(adminPool, ADMIN, { latest: "1.1.0", min: "1.1.0" }, npm);
    assert.equal((await cU.checkNow()).code, "update_required");
    net.up = false;
    assert.equal((await cU.checkNow()).code, "offline");
    net.up = true;
    assert.equal((await client("pc-upd-node", { appVersion: "1.1.0" }).checkNow()).code, "ok");
  });

  test("refused: not on npm, minimum newer than latest, bad text", async () => {
    await assert.rejects(A.setUpdate(adminPool, ADMIN, { latest: "9.9.9" }, npm), /not on npm/);
    await assert.rejects(A.setUpdate(adminPool, ADMIN, { latest: "1.1.0", min: "1.2.0" }, npm), /cannot be newer/);
    await assert.rejects(A.setUpdate(adminPool, ADMIN, { latest: "latest" }, npm), /write versions like/);
    await assert.rejects(A.setUpdate(adminPool, ADMIN, { min: "1.0.0" }, npm), /needs a latest version/);
  });

  test("long notes keep the token within YUMI 1.0's 4096 limit; off removes the offer", async () => {
    await A.setSetting(adminPool, ADMIN, "support_contact", "W".repeat(200));
    await A.setUpdate(adminPool, ADMIN, { latest: "1.1.0", notesEn: "E".repeat(300), notesZh: "新".repeat(300) }, npm);
    const v = await client("pc-upd-node", { appVersion: "1.1.0" }).checkNow();
    assert.ok(readState(cU).token.length <= 4096, `token ${readState(cU).token.length}`);
    assert.equal(v.update.latest, "1.1.0");
    await A.setUpdate(adminPool, ADMIN, {});
    assert.equal((await cU.checkNow()).update, null);
    await A.setSetting(adminPool, ADMIN, "support_contact", "WeChat: yumi-support");
  });
});

describe("G. brute force", () => {
  test("10 wrong keys from one address → locked out for an hour", async () => {
    const srv = createLicenceApp({ pool: apiPool, signer: { privateKey: signKey, kid: "k1" }, log: { error() {} } });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    const url = `http://127.0.0.1:${srv.address().port}`;
    const m = client("pc-brute", { serverUrl: url });
    for (let i = 0; i < 10; i++) assert.equal((await m.activate(`YUMI-AAAAA-AAAAA-AAAAA-AAAA${i}`)).error, "invalid_key");
    const r = await m.activate(KEY);
    assert.equal(r.error, "too_many_attempts");
    await new Promise((r2) => srv.close(r2));
  });
});
