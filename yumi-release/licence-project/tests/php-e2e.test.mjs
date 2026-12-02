// End-to-end tests for the PHP edition (Hostinger web hosting):
// real MySQL + real PHP (two sites like hPanel subdomains) + setup page + admin panel + the real YUMI licence module.
// Run:  node --import ./tests/register.mjs --test tests/php-e2e.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after, before, describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { LicenceManager } from "../client/src/yumi/licence/manager.ts";

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const DB = "yumi_php_test";
const DBUSER = "yumi_php_t";
const DBPASS = randomBytes(15).toString("base64url");
const ADMIN_EMAIL = "owner@example.com";
const ADMIN_PASS = "correct horse battery 9";
const SOCK = process.env.TEST_DB_SOCKET || "/var/run/mysqld/mysqld.sock"; // e.g. a MariaDB socket
const mysqlRoot = (sql) => execFileSync("mysql", ["-uroot", "-S", SOCK], { input: sql, stdio: ["pipe", "pipe", "pipe"] });

const home = join(mkdtempSync(join(tmpdir(), "yumi-php-")), "home", "u123");
const site = join(home, "domains", "yumiservices.com", "public_html");
const adminDir = join(site, "admin");
const licDir = join(site, "licence");
const procs = [];
const phpProblems = [];
let A; // admin base url (host "localhost")
let L; // licence base url (host "127.0.0.1")
let PUB;
let SECRET;
let KEY;
let LIC;

// ---------- helpers ----------
function totp(secretB32, offset = 0) {
  const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const c of secretB32.replace(/\s/g, "").toUpperCase()) bits += alpha.indexOf(c).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const step = Math.floor(Date.now() / 30000) + offset;
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(step / 2 ** 32), 0);
  msg.writeUInt32BE(step >>> 0, 4);
  const h = createHmac("sha1", key).update(msg).digest();
  const o = h[19] & 15;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0");
}

class Browser {
  constructor(base) {
    this.base = base;
    this.cookie = "";
    this.csrf = "";
  }
  async req(method, path, fields) {
    const headers = {};
    if (this.cookie) headers.cookie = this.cookie;
    let body;
    if (fields) {
      headers["content-type"] = "application/x-www-form-urlencoded";
      body = new URLSearchParams({ csrf: this.csrf, ...fields }).toString();
    }
    const res = await fetch(this.base + path, { method, headers, body, redirect: "manual" });
    for (const c of res.headers.getSetCookie()) {
      const kv = c.split(";")[0];
      if (kv.startsWith("yumiadm=")) this.cookie = kv;
    }
    const text = await res.text();
    const m = text.match(/name="csrf" value="([^"]+)"/);
    if (m) this.csrf = m[1];
    return { status: res.status, location: res.headers.get("location"), text, headers: res.headers };
  }
  get(path) {
    return this.req("GET", path);
  }
  post(path, fields) {
    return this.req("POST", path, fields);
  }
  async follow(r) {
    return r.status === 303 ? this.get(r.location) : r;
  }
}

function startPhp(dir, host) {
  return new Promise((resolve, reject) => {
    // The 4b tests rewrite config.php while the server runs: re-check changed files on every request.
    const p = spawn("php", ["-d", "opcache.revalidate_freq=0", "-S", `${host}:0`, "-t", dir, join(dir, "index.php")], {
      env: { ...process.env, YUMI_TEST_DB_SOCKET: SOCK },
      stdio: ["ignore", "pipe", "pipe"],
    });
    procs.push(p);
    const onData = (d) => {
      const text = String(d);
      for (const line of text.split("\n")) if (/PHP (Warning|Notice|Fatal|Deprecated|Parse)/.test(line)) phpProblems.push(line);
      const m = text.match(/Development Server \(http:\/\/[^:]+:(\d+)\) started/);
      if (m) resolve(Number(m[1]));
    };
    p.stdout.on("data", onData);
    p.stderr.on("data", onData);
    p.on("exit", (c) => reject(new Error(`php exited ${c}`)));
  });
}

const net = { up: true };
const clock = { wall: Date.now(), mono: 5_000_000 };
function client(name, extra = {}) {
  const dir = join(home, "..", "pcs", name);
  const skew = { s: 0 };
  const m = new LicenceManager({
    stateDir: dir,
    serverUrl: L,
    trustedKeys: { k1: PUB },
    appVersion: "1.0.0-test",
    now: () => Date.now() + skew.s * 1000,
    mono: () => clock.mono,
    fetchImpl: (u, i) => (net.up ? fetch(u, i) : Promise.reject(new TypeError("fetch failed"))),
    random: () => 0.5,
    ...extra,
  });
  m.skew = skew;
  m.dir = dir;
  return m;
}
const stateOf = (c) => JSON.parse(readFileSync(join(c.dir, "licence", "state.json"), "utf8"));

const admin = new Browser("");
// Paid-until changes ask for confirmation first (S2); the helper confirms, the confirm page has its own test.
const act = (fields) =>
  admin.post("/licence", { id: LIC, ...(["extend", "until"].includes(fields.do) ? { confirm: "1" } : {}), ...fields });
const sql = (q) => execFileSync("mysql", ["-uroot", "-S", SOCK, "-NBe", q, DB], { encoding: "utf8" }).trim();
async function loginAs(email, password) {
  const b = new Browser(A);
  await b.get("/login");
  const r = await b.post("/login", { email, password });
  assert.equal(r.status, 303, `login ${email}`);
  return b;
}
const auditActions = () => execFileSync("mysql", ["-uroot", "-S", SOCK, "-NBe", `SELECT action FROM ${DB}.audit_log`], { encoding: "utf8" });

before(async () => {
  mysqlRoot(`DROP DATABASE IF EXISTS ${DB}; CREATE DATABASE ${DB} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
    DROP USER IF EXISTS '${DBUSER}'@'localhost'; CREATE USER '${DBUSER}'@'localhost' IDENTIFIED BY '${DBPASS}';
    GRANT ALL PRIVILEGES ON ${DB}.* TO '${DBUSER}'@'localhost';`);
  mkdirSync(site, { recursive: true });
  cpSync(join(ROOT, "php-server"), adminDir, { recursive: true });
  cpSync(join(ROOT, "php-server"), licDir, { recursive: true });
  if (process.env.PHP_E2E_APACHE === "1") {
    // Same tests through Apache + mod_php with the shipped .htaccess (closest to Hostinger's web server).
    const { writeFileSync, chmodSync } = await import("node:fs");
    execFileSync("chmod", ["-R", "a+rwX", join(home, "..", "..")]);
    writeFileSync("/etc/apache2/sites-available/yumi-e2e.conf", [8091, 8092].map((port, i) => {
      const dir = i === 0 ? adminDir : licDir;
      return `Listen ${port}\n<VirtualHost *:${port}>\n DocumentRoot ${dir}\n SetEnv YUMI_TEST_DB_SOCKET ${SOCK}\n php_admin_value opcache.revalidate_freq 0\n <Directory ${dir}>\n  AllowOverride All\n  Require all granted\n </Directory>\n</VirtualHost>\n`;
    }).join(""));
    execFileSync("a2ensite", ["yumi-e2e"]);
    execFileSync("apachectl", ["graceful"]);
    await new Promise((r) => setTimeout(r, 1500));
    A = "http://localhost:8091";
    L = "http://127.0.0.1:8092";
  } else {
    A = `http://localhost:${await startPhp(adminDir, "localhost")}`;
    L = `http://127.0.0.1:${await startPhp(licDir, "127.0.0.1")}`;
  }
  admin.base = A;
});

after(async () => {
  for (const p of procs) p.kill();
  if (process.env.PHP_E2E_APACHE === "1") {
    execFileSync("a2dissite", ["yumi-e2e"]);
    execFileSync("apachectl", ["graceful"]);
  }
  rmSync(join(home, "..", ".."), { recursive: true, force: true });
  mysqlRoot(`DROP DATABASE IF EXISTS ${DB}; DROP USER IF EXISTS '${DBUSER}'@'localhost';`);
});

describe("1. setup page", () => {
  test("before setup: setup page shows, API says not installed", async () => {
    const r = await admin.get("/");
    assert.equal(r.status, 200);
    assert.match(r.text, /YUMI AI server — setup/);
    assert.doesNotMatch(r.text, /✖/, "all checks pass");
    const h = await fetch(`${L}/v1/health`);
    assert.equal(h.status, 503);
  });

  test("wrong database password is refused with a clear message", async () => {
    const r = await admin.post("/setup", {
      db_name: DB, db_user: DBUSER, db_pass: "wrong", admin_email: ADMIN_EMAIL, admin_pass: ADMIN_PASS, admin_pass2: ADMIN_PASS, support: "Email: help@example.com",
    });
    assert.equal(r.status, 200);
    assert.match(r.text, /Could not connect to the database/);
  });

  test("setup creates tables, private folder, signing key and admin; 2-step code required", async () => {
    let r = await admin.post("/setup", {
      db_name: DB, db_user: DBUSER, db_pass: DBPASS, admin_email: ADMIN_EMAIL, admin_pass: ADMIN_PASS, admin_pass2: ADMIN_PASS, support: "Email: help@example.com",
    });
    assert.equal(r.status, 303, r.text.slice(0, 300));
    r = await admin.follow(r);
    SECRET = decodeURIComponent(r.text.match(/secret=([A-Z2-7]+)/)[1]);
    let bad = await admin.post("/setup/2fa", { code: "000000" });
    assert.match(bad.text, /did not match/);
    r = await admin.post("/setup/2fa", { code: totp(SECRET) });
    assert.equal(r.status, 303);
    r = await admin.follow(r);
    assert.match(r.text, /Setup complete/);
    PUB = r.text.match(/k1 ([A-Za-z0-9_-]{43})/)[1];
    const priv = join(home, "yumi-private");
    assert.ok(existsSync(join(priv, "config.php")));
    assert.equal(statSync(join(priv, "config.php")).mode & 0o777, 0o600);
    assert.equal(statSync(join(priv, "keys", "k1.secret")).mode & 0o777, 0o600);
    assert.ok(!priv.startsWith(site), "private folder is outside the website");
  });

  test("setup cannot run again; licence site finds the same private folder", async () => {
    assert.equal((await admin.get("/setup")).status, 404);
    const h = await (await fetch(`${L}/v1/health`)).json();
    assert.equal(h.ok, true);
  });

  test("admin panel is not reachable on the licence address", async () => {
    const r = await fetch(`${L}/login`);
    assert.equal(r.status, 404);
    assert.ok([403, 404].includes((await fetch(`${L}/app/schema.sql`)).status), "program files never served");
  });
});

describe("2. admin login security", () => {
  test("logout, then login with email and password (no code at login, S2)", async () => {
    await admin.post("/logout", {});
    assert.equal((await admin.get("/")).status, 303);
    await admin.get("/login");
    let r = await admin.post("/login", { email: ADMIN_EMAIL, password: "not the password!!" });
    assert.match(r.text, /wrong/);
    await admin.get("/login");
    const loginPage = (await admin.get("/login")).text;
    assert.doesNotMatch(loginPage, /name="code"/, "no code box at login");
    // B4: style and script links carry a content fingerprint, so a new upload is never served from an old CDN copy.
    for (const asset of ["admin.css", "admin.js", "qrcode.js"]) {
      assert.match(loginPage, new RegExp(`/assets/${asset.replace(".", "\\.")}\\?v=[0-9a-f]{10}"`), asset);
    }
    r = await admin.post("/login", { email: ADMIN_EMAIL, password: ADMIN_PASS });
    assert.equal(r.status, 303, "logged in");
    assert.equal(r.location, "/");
    assert.match((await admin.get("/")).text, /Dashboard/);
  });

  test("risky actions (Settings) need the authenticator code; one code unlocks them for 15 minutes", async () => {
    let page = (await admin.get("/settings")).text;
    assert.match(page, /Risky actions are locked/);
    let r = await admin.follow(await admin.post("/settings", { support_contact: "changed without code", locked_check_minutes: "5", warn_days: "7", copy_flag_limit: "3", display_timezone: "UTC" }));
    assert.match(r.text, /risky action/);
    assert.doesNotMatch((await admin.get("/settings")).text, /changed without code/);
    r = await admin.follow(await admin.post("/unlock", { code: "000000", back: "/settings" }));
    assert.match(r.text, /did not match/);
    r = await admin.follow(await admin.post("/unlock", { code: totp(SECRET, 1), back: "/settings" }));
    assert.match(r.text, /unlocked for 15 minutes/);
    assert.doesNotMatch(r.text, /Risky actions are locked/);
  });

  test("forms without the security token change nothing", async () => {
    const saved = admin.csrf;
    admin.csrf = "forged";
    const r = await admin.post("/licences/new", { email: "x@example.com", devices: "1", grace: "72", check: "60", period: "none" });
    admin.csrf = saved;
    assert.match(r.text, /form expired/);
    assert.doesNotMatch((await admin.get("/licences")).text, /x@example\.com/);
  });
});

describe("3. licences from the admin panel → YUMI", () => {
  let c1;
  let c2;
  test("create a licence; key shown at creation, later only with Show key", async () => {
    await admin.get("/licences/new");
    let r = await admin.post("/licences/new", {
      email: "Buyer@Example.com", name: "Buyer", plan: "Pro", devices: "1", period: "days", days: "30", grace: "72", check: "60",
      feat_chat: "1", feat_channels: "1", feat_automations: "1", feat_skills: "1", note: "first sale",
    });
    assert.equal(r.status, 303);
    LIC = r.location.match(/id=(lic_[0-9a-z]+)/)[1];
    r = await admin.follow(r);
    KEY = r.text.match(/code class="copy big">(YUMI-[0-9A-Z-]+)</)[1];
    assert.doesNotMatch((await admin.get(`/licence?id=${LIC}`)).text, new RegExp(KEY), "not shown again");
  });

  test("YUMI activates; second computer refused; admin allows 2", async () => {
    c1 = client("pc1");
    const a = await c1.activate(KEY);
    assert.equal(a.ok, true, a.message);
    assert.equal(a.view.plan, "Pro");
    assert.equal(a.view.support, "Email: help@example.com");
    c2 = client("pc2");
    const b = await c2.activate(KEY);
    assert.equal(b.error, "device_limit");
    await admin.get(`/licence?id=${LIC}`);
    await act({ do: "limits", plan: "Pro", devices: "2", grace: "72", check: "60" });
    assert.equal((await c2.activate(KEY)).ok, true);
    const again = await c2.activate(KEY);
    assert.equal(again.ok, true, "re-activation on the same computer reuses its seat");
  });

  test("suspend with reason → YUMI locked with that text; turn on → works", async () => {
    await admin.get(`/licence?id=${LIC}`);
    await act({ do: "status", status: "suspended", reason: "payment_overdue", message: "" });
    let v = await c1.checkNow();
    assert.equal(v.code, "suspended");
    assert.match(v.message, /payment is overdue/);
    await act({ do: "status", status: "active", reason: "payment_overdue", message: "" });
    v = await c1.checkNow();
    assert.equal(v.code, "ok");
  });

  test("block with own message → shown exactly", async () => {
    await admin.get(`/licence?id=${LIC}`);
    await act({ do: "status", status: "blocked", reason: "other", message: "Call us please." });
    assert.equal((await c1.checkNow()).message, "Call us please.");
    await act({ do: "status", status: "active", reason: "other", message: "" });
    assert.equal((await c1.checkNow()).code, "ok");
  });

  test("paid-until: date in the past → expired; +30 days → active; YUMI stops offline at the date", async () => {
    await admin.get(`/licence?id=${LIC}`);
    await act({ do: "until", until: "2020-01-01" });
    assert.equal((await c1.checkNow()).code, "expired");
    await act({ do: "extend", days: "30" });
    assert.equal((await c1.checkNow()).code, "ok");
    net.up = false;
    c1.skew.s = 31 * 86400;
    assert.equal(c1.status().code, "expired");
    c1.skew.s = 0;
    net.up = true;
    await c1.checkNow();
  });

  test("offline: a paid period works offline until its end date; no end date or setting off uses the hours", async () => {
    const DAY = 86400;
    const ymd = (d) => new Date(Date.now() + d * DAY * 1000).toISOString().slice(0, 10);
    const settings = (on) => admin.post("/settings", {
      support_contact: "Email: help@example.com", locked_check_minutes: "5", warn_days: "7", copy_flag_limit: "3", display_timezone: "UTC",
      ...(on ? { offline_until_paid: "1" } : {}),
    });
    const offlineAfter = async (days) => {
      net.up = false;
      await c1.checkNow();
      c1.skew.s = days * DAY;
      const code = c1.status().code;
      c1.skew.s = 0;
      net.up = true;
      await c1.checkNow();
      return code;
    };
    await admin.get(`/licence?id=${LIC}`);
    await act({ do: "until", until: ymd(20) });
    await c1.checkNow();
    assert.equal(await offlineAfter(10), "offline", "paid 20 days: still works after 10 days without the server");
    assert.equal(await offlineAfter(19), "offline", "paid 20 days: still works after 19 days without the server");
    assert.equal(await offlineAfter(21), "expired", "stops on the paid-until date even offline");
    await admin.get("/settings");
    await settings(false);
    await c1.checkNow();
    assert.equal(await offlineAfter(2), "offline", "setting off: 72 hours still allowed");
    assert.equal(await offlineAfter(4), "offline_too_long", "setting off: back to the 72-hour limit");
    await admin.get("/settings");
    await settings(true);
    assert.match((await admin.get("/settings")).text, /name="offline_until_paid" value="1" checked/);
    await admin.get(`/licence?id=${LIC}`);
    await act({ do: "until", until: "none" });
    await c1.checkNow();
    assert.equal(await offlineAfter(2), "offline", "no end date: 72 hours allowed");
    assert.equal(await offlineAfter(4), "offline_too_long", "no end date: uses the licence hours");
    await act({ do: "extend", days: "30" });
    assert.equal((await c1.checkNow()).code, "ok");
  });

  test("plan switches: channels off reaches YUMI", async () => {
    await admin.get(`/licence?id=${LIC}`);
    await act({ do: "features", feat_chat: "1", feat_automations: "1", feat_skills: "1" });
    const v = await c1.checkNow();
    assert.equal(v.features.channels, false);
    assert.equal(v.features.chat, true);
    await act({ do: "features", feat_chat: "1", feat_channels: "1", feat_automations: "1", feat_skills: "1" });
    assert.equal((await c1.checkNow()).features.channels, true);
  });

  test("remove a computer → locked; restore → works", async () => {
    const dev = stateOf(c2).device_id;
    await admin.get(`/licence?id=${LIC}`);
    await act({ do: "device_remove", device: dev, reason: "device_removed" });
    assert.equal((await c2.checkNow()).code, "device_removed");
    await act({ do: "device_restore", device: dev });
    assert.notEqual((await c2.checkNow()).code, "device_removed");
  });

  test("copied installation is detected and stopped", async () => {
    const c3 = client("pc3-copy");
    cpSync(join(c1.dir, "licence"), join(c3.dir, "licence"), { recursive: true });
    let v1;
    let v3;
    for (let i = 0; i < 4; i++) {
      v1 = await c1.checkNow();
      v3 = await c3.checkNow();
    }
    assert.equal(v1.code, "device_removed");
    assert.equal(v3.reason_code, "device_copied");
    await admin.get(`/licence?id=${LIC}`);
    await act({ do: "device_restore", device: stateOf(c1).device_id });
    assert.equal((await c1.checkNow()).code, "ok");
  });

  test("tampered saved licence and fake key are rejected", async () => {
    const fake = client("pc1", { trustedKeys: { k1: "A".repeat(43) } });
    assert.equal(fake.status().code, "invalid");
  });

  test("customer deactivates → seat freed", async () => {
    const d = await c2.deactivate();
    assert.equal(d.ok, true);
    assert.equal((await client("pc4").activate(KEY)).ok, true);
  });

  test("new licence key: old key stops activating, new key works", async () => {
    await admin.get(`/licence?id=${LIC}`);
    const r = await admin.follow(await act({ do: "reset_key", confirm: "1" }));
    const newKey = r.text.match(/code class="copy big">(YUMI-[0-9A-Z-]+)</)[1];
    assert.notEqual(newKey, KEY);
    assert.equal((await client("pc5").activate(KEY)).error, "invalid_key");
    await act({ do: "limits", plan: "Pro", devices: "5", grace: "72", check: "60" });
    assert.equal((await client("pc6").activate(newKey)).ok, true);
  });
});

describe("4. settings, reasons, backup key, activity", () => {
  test("support text and reason text changes reach YUMI", async () => {
    await admin.get("/settings");
    await admin.post("/settings", { support_contact: "WeChat: yumi-help", locked_check_minutes: "5", warn_days: "7", copy_flag_limit: "3", display_timezone: "Asia/Shanghai" });
    const page = (await admin.get("/settings")).text;
    const fields = {};
    for (const m of page.matchAll(/name="(title_[a-z_]+|msg_[a-z_]+)"[^>]*value="([^"]*)"/g)) fields[m[1]] = m[2].replaceAll("&#039;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&");
    fields.msg_payment_overdue = "Please pay your YUMI AI invoice.";
    await admin.post("/settings/reasons", fields);
    const c = client("pc7");
    await admin.get(`/licence?id=${LIC}`);
    const r = await admin.follow(await act({ do: "reset_key", confirm: "1" }));
    const k = r.text.match(/code class="copy big">(YUMI-[0-9A-Z-]+)</)[1];
    assert.equal((await c.activate(k)).view.support, "WeChat: yumi-help");
    await act({ do: "status", status: "suspended", reason: "payment_overdue", message: "" });
    assert.equal((await c.checkNow()).message, "Please pay your YUMI AI invoice.");
    await act({ do: "status", status: "active", reason: "payment_overdue", message: "" });
  });

  test("backup key downloads once and its secret is not kept on the server", async () => {
    await admin.get("/settings");
    const r = await admin.post("/settings/backup-key", {});
    assert.match(r.headers.get("content-disposition") || "", /KEEP-OFFLINE/);
    assert.match(r.text, /secret: [A-Za-z0-9+/=]{80,}/);
    const priv = join(home, "yumi-private", "keys");
    assert.ok(existsSync(join(priv, "k2.public.txt")));
    assert.ok(!existsSync(join(priv, "k2.secret")));
    await admin.get("/settings");
    const again = await admin.follow(await admin.post("/settings/backup-key", {}));
    assert.match(again.text, /already exists/);
  });

  test("activity shows admin changes and YUMI events", async () => {
    const t = auditActions();
    for (const a of ["setup_completed", "admin_login", "licence_created", "licence_changed", "device_activated", "possible_copy", "device_changed", "licence_key_replaced", "setting_changed", "reason_changed", "backup_key_created"]) {
      assert.match(t, new RegExp(`^${a}$`, "m"), `missing ${a}`);
    }
    assert.match((await admin.get("/activity")).text, /licence changed/);
  });
});

describe("4b. YUMI AI updates (Settings → YUMI AI updates)", () => {
  // Fake npm registry: this server asks npm for the file fingerprint when the admin saves a version.
  const FAKE_INT = (n) => `sha512-${Buffer.alloc(64, n).toString("base64")}`;
  const published = { "1.1.0": FAKE_INT(1), "1.2.0-beta.1": FAKE_INT(2) };
  let registry;
  let cU;
  const saveUpdates = async (fields) =>
    admin.follow(await admin.post("/settings/updates", { update_latest: "", update_min: "", update_notes_en: "", update_notes_zh: "", ...fields }));
  const settingsPage = async () => (await admin.get("/settings")).text;

  before(async () => {
    const http = await import("node:http");
    const { writeFileSync } = await import("node:fs");
    registry = http.createServer((req, res) => {
      const m = req.url.match(/^\/yumi-ai\/([^/?]+)$/);
      const v = m ? decodeURIComponent(m[1]) : null;
      if (v && published[v]) {
        res.writeHead(200, { "content-type": "application/json" });
        res.end(JSON.stringify({ name: "yumi-ai", version: v, dist: { integrity: published[v], tarball: "x" } }));
      } else {
        res.writeHead(404, { "content-type": "application/json" });
        res.end('{"error":"Not found"}');
      }
    });
    await new Promise((r) => registry.listen(0, "127.0.0.1", r));
    const cfg = join(home, "yumi-private", "config.php");
    const text = readFileSync(cfg, "utf8").replace(/\);\s*$/, `  'npm_registry' => 'http://127.0.0.1:${registry.address().port}',\n);\n`);
    writeFileSync(cfg, text);
    // PHP's opcache re-reads changed files at most every 2 s (revalidate_freq): wait so config.php is seen.
    await new Promise((r) => setTimeout(r, 2500));
    await admin.get("/licences/new");
    const r = await admin.follow(await admin.post("/licences/new", {
      email: "upd@example.com", name: "Updater", plan: "Pro", devices: "3", period: "days", days: "30", grace: "72", check: "60",
      feat_chat: "1", feat_channels: "1", feat_automations: "1", feat_skills: "1", note: "update tests",
    }));
    const key = r.text.match(/code class="copy big">(YUMI-[0-9A-Z-]+)</)[1];
    cU = client("pc-upd", { appVersion: "1.0.0" });
    assert.equal((await cU.activate(key)).ok, true);
  });
  after(() => registry?.close());

  test("no offer by default", async () => {
    assert.equal((await cU.checkNow()).update, null);
    assert.match(await settingsPage(), /No update is offered right now/);
  });

  test("admin offers 1.1.0 → YUMI 1.0.0 sees it with npm's fingerprint; voluntary; a 1.1.0 YUMI sees nothing new", async () => {
    await admin.get("/settings");
    const r = await saveUpdates({ update_latest: "1.1.0", update_notes_en: "Faster in China.", update_notes_zh: "中国网络下更快。" });
    assert.match(r.text, /Computers see version 1\.1\.0/);
    assert.match(await settingsPage(), /Offering <b>1\.1\.0<\/b>/);
    const v = await cU.checkNow();
    assert.equal(v.code, "ok");
    assert.equal(v.allowed, true);
    assert.deepEqual(v.update, {
      current: "1.0.0", latest: "1.1.0", integrity: published["1.1.0"], min: null,
      notes_en: "Faster in China.", notes_zh: "中国网络下更快。", available: true, required: false,
    });
    const newer = client("pc-upd", { appVersion: "1.1.0" });
    assert.equal(newer.status().update.available, false);
    assert.match(auditActions(), /setting_changed/);
  });

  test("refused: version not on npm, minimum newer than latest, bad version text — nothing changes", async () => {
    await admin.get("/settings");
    let r = await saveUpdates({ update_latest: "9.9.9" });
    assert.match(r.text, /Version 9\.9\.9 of yumi-ai is not on npm/);
    r = await saveUpdates({ update_latest: "1.1.0", update_min: "1.2.0" });
    assert.match(r.text, /minimum version cannot be newer/);
    r = await saveUpdates({ update_latest: "latest" });
    assert.match(r.text, /Write versions like 1\.1\.0/);
    r = await saveUpdates({ update_min: "1.0.0" });
    assert.match(r.text, /needs a latest version/);
    assert.equal((await cU.checkNow()).update.latest, "1.1.0", "the earlier offer is untouched");
  });

  test("minimum version: older YUMI locks only after an online check, keeps working offline, works again once updated", async () => {
    await admin.get("/settings");
    await saveUpdates({ update_latest: "1.1.0", update_min: "1.1.0" });
    let v = await cU.checkNow();
    assert.equal(v.code, "update_required");
    assert.equal(v.allowed, false);
    assert.equal(v.update.required, true);
    assert.match(v.message, /\(1\.0\.0\) can no longer be used\. Update to 1\.1\.0/);
    net.up = false;
    v = await cU.checkNow();
    assert.equal(v.code, "offline", "cannot update while offline, so it keeps working");
    assert.equal(v.allowed, true);
    net.up = true;
    assert.equal((await cU.checkNow()).code, "update_required");
    const updated = client("pc-upd", { appVersion: "1.1.0" }); // same computer after the update
    v = await updated.checkNow();
    assert.equal(v.code, "ok");
    assert.equal(v.update.required, false);
    const unknown = client("pc-upd", { appVersion: "unknown" }); // version cannot be read: never locked by updates
    assert.equal(unknown.status().code, "ok");
    assert.equal(unknown.status().update, null);
  });

  test("prerelease versions order correctly (1.2.0-beta.1 is newer than 1.1.0, older than 1.2.0)", async () => {
    await admin.get("/settings");
    await saveUpdates({ update_latest: "1.2.0-beta.1" });
    const v = await client("pc-upd", { appVersion: "1.1.0" }).checkNow();
    assert.equal(v.update.available, true);
    assert.equal(client("pc-upd", { appVersion: "1.2.0" }).status().update.available, false);
  });

  test("long notes and support text never push the signal past what YUMI 1.0 accepts (4096)", async () => {
    await admin.get("/settings");
    await admin.post("/settings", {
      support_contact: "W".repeat(200), locked_check_minutes: "5", warn_days: "7", copy_flag_limit: "3", display_timezone: "UTC", offline_until_paid: "1",
    });
    await saveUpdates({ update_latest: "1.1.0", update_notes_en: "E".repeat(300), update_notes_zh: "新".repeat(300) });
    const v = await cU.checkNow();
    const token = stateOf(cU).token;
    assert.ok(token.length <= 4096, `token ${token.length} chars`);
    assert.equal(v.update.latest, "1.1.0", "the offer itself is kept");
    await admin.post("/settings", {
      support_contact: "Email: help@example.com", locked_check_minutes: "5", warn_days: "7", copy_flag_limit: "3", display_timezone: "UTC", offline_until_paid: "1",
    });
  });

  test("turning offers off: empty latest removes the offer", async () => {
    await admin.get("/settings");
    const r = await saveUpdates({});
    assert.match(r.text, /Update offers turned off/);
    assert.equal((await cU.checkNow()).update, null);
  });
});

describe("5. API hardening and brute force", () => {
  test("wrong method / type / size / json", async () => {
    const post = (b, h = { "content-type": "application/json" }) => fetch(`${L}/v1/activate`, { method: "POST", headers: h, body: b });
    assert.equal((await fetch(`${L}/v1/activate`)).status, 405);
    assert.equal((await post("{}", { "content-type": "text/plain" })).status, 415);
    assert.equal((await post(JSON.stringify({ x: "a".repeat(10000) }))).status, 413);
    assert.equal((await post("{nope")).status, 400);
    assert.equal((await fetch(`${L}/v1/nope`)).status, 404);
  });

  test("10 wrong licence keys → locked out", async () => {
    const m = client("pc-brute");
    const errors = [];
    for (let i = 0; i < 12; i++) errors.push((await m.activate(`YUMI-AAAAA-AAAAA-AAAAA-AAAA${i % 10}`)).error);
    const firstLock = errors.indexOf("too_many_attempts");
    assert.ok(firstLock > 0 && firstLock <= 10, errors.join(","));
    assert.ok(errors.slice(0, firstLock).every((e) => e === "invalid_key"));
    assert.equal((await m.activate(KEY)).error, "too_many_attempts", "even the right key waits");
  });

  test("admin account locks after 5 wrong passwords", async () => {
    const b = new Browser(A);
    for (let i = 0; i < 5; i++) {
      await b.get("/login");
      await b.post("/login", { email: ADMIN_EMAIL, password: "wrong password!!", code: "123456" });
    }
    await b.get("/login");
    const r = await b.post("/login", { email: ADMIN_EMAIL, password: ADMIN_PASS, code: totp(SECRET) });
    assert.match(r.text, /locked/);
  });
});

describe("7. S2: database upgrade, keys shown again, confirm, admins, logs", () => {
  let mgr;
  let viewer;
  test("an S1 database is upgraded on the first admin page: nothing lost, existing admin = main admin", async () => {
    sql("ALTER TABLE admin_users DROP COLUMN role; ALTER TABLE licences DROP COLUMN key_enc; DELETE FROM settings WHERE name = 'schema_version';");
    const before = sql("SELECT COUNT(*) FROM licences");
    assert.match((await admin.get("/")).text, /Dashboard/);
    assert.equal(sql("SELECT value FROM settings WHERE name = 'schema_version'"), "2");
    assert.equal(sql("SELECT GROUP_CONCAT(DISTINCT role) FROM admin_users"), "owner");
    assert.equal(sql("SELECT COUNT(*) FROM licences"), before);
    assert.equal(sql("SELECT COUNT(*) FROM licences WHERE key_enc IS NOT NULL"), "0");
    assert.match(auditActions(), /database_upgraded/);
    // The licence service keeps working, and an old licence explains why its key cannot be shown.
    assert.equal((await (await fetch(`${L}/v1/health`)).json()).ok, true);
    const page = (await admin.get(`/licence?id=${LIC}`)).text;
    assert.match(page, /made before keys could be shown again/);
    assert.doesNotMatch(page, /Show key/);
  });

  test("a new licence key can be shown again later (and the viewing is logged)", async () => {
    let r = await admin.post("/licences/new", { email: "again@example.com", plan: "Standard", devices: "1", period: "days", days: "30", grace: "72", check: "60", feat_chat: "1" });
    const pid = r.location.match(/id=(lic_[0-9a-z]+)/)[1];
    r = await admin.follow(r);
    const key = r.text.match(/code class="copy big">(YUMI-[0-9A-Z-]+)</)[1];
    assert.match(r.text, /show it again later/);
    let page = (await admin.get(`/licence?id=${pid}`)).text;
    assert.doesNotMatch(page, new RegExp(key), "not on the page by itself");
    assert.match(page, /Show key/);
    assert.doesNotMatch(sql(`SELECT key_enc FROM licences WHERE public_id = '${pid}'`), new RegExp(key.replace(/-/g, "")), "stored encrypted");
    page = (await admin.follow(await admin.post("/licence", { id: pid, do: "show_key" }))).text;
    assert.match(page, new RegExp(`code class="copy big">${key}<`));
    assert.match(auditActions(), /licence_key_viewed/);
    // (Activating from this test machine is locked out by section 5; the stored key must be the created one.)
    // "Make a new key" gives a key that can be shown again too.
    page = (await admin.follow(await admin.post("/licence", { id: pid, do: "reset_key", confirm: "1" }))).text;
    const key2 = page.match(/code class="copy big">(YUMI-[0-9A-Z-]+)</)[1];
    page = (await admin.follow(await admin.post("/licence", { id: pid, do: "show_key" }))).text;
    assert.match(page, new RegExp(key2));
  });

  test("paid-until changes wait for Confirm; Cancel changes nothing", async () => {
    const before = sql(`SELECT IFNULL(paid_until, 'none') FROM licences WHERE public_id = '${LIC}'`);
    for (const fields of [{ do: "extend", days: "30" }, { do: "extend", days: "365" }, { do: "until", until: "2031-01-15" }, { do: "until", until: "none" }]) {
      await admin.get(`/licence?id=${LIC}`);
      const r = await admin.post("/licence", { id: LIC, ...fields });
      assert.equal(r.status, 200);
      assert.match(r.text, /Confirm the change/);
      assert.match(r.text, /After the change/);
      assert.match(r.text, /Cancel/);
      assert.equal(sql(`SELECT IFNULL(paid_until, 'none') FROM licences WHERE public_id = '${LIC}'`), before, `no change before Confirm (${JSON.stringify(fields)})`);
    }
    await admin.get(`/licence?id=${LIC}`);
    const ok = await admin.follow(await admin.post("/licence", { id: LIC, do: "until", until: "2031-01-15", confirm: "1" }));
    assert.match(ok.text, /Done: paid until 2031-01-15/);
    assert.match(sql(`SELECT paid_until FROM licences WHERE public_id = '${LIC}'`), /^2031-01-15/);
  });

  test("main admin adds a manager and a viewer", async () => {
    await admin.get("/admins");
    for (const [email, role] of [["mgr@example.com", "manager"], ["view@example.com", "viewer"]]) {
      const r = await admin.follow(await admin.post("/admins", { do: "add", email, role, pass1: "manager pass 123", pass2: "manager pass 123" }));
      assert.match(r.text, /Admin added/);
    }
    assert.equal(sql("SELECT role FROM admin_users WHERE email = 'mgr@example.com'"), "manager");
    mgr = await loginAs("mgr@example.com", "manager pass 123");
    viewer = await loginAs("view@example.com", "manager pass 123");
  });

  test("manager: creates and changes licences, shows keys; no Settings, Admins or log deletion", async () => {
    const home = (await mgr.get("/")).text;
    assert.match(home, /New licence/);
    assert.doesNotMatch(home, /href="\/settings"|href="\/admins"/);
    await mgr.get("/licences/new");
    const r = await mgr.post("/licences/new", { email: "bymanager@example.com", plan: "Standard", devices: "1", period: "none", grace: "72", check: "60" });
    assert.equal(r.status, 303);
    const pid = r.location.match(/id=(lic_[0-9a-z]+)/)[1];
    await mgr.follow(r);
    assert.match((await mgr.follow(await mgr.post("/licence", { id: pid, do: "show_key" }))).text, /code class="copy big">YUMI-/);
    assert.equal((await mgr.get("/settings")).status, 403);
    assert.equal((await mgr.get("/admins")).status, 403);
    assert.equal((await mgr.post("/activity", { older: "all", confirm: "1" })).status, 403);
    assert.equal((await mgr.post("/unlock", { code: totp(SECRET), back: "/settings" })).status, 403);
  });

  test("viewer: looks only (no keys, no buttons, changes refused)", async () => {
    const list = (await viewer.get("/licences")).text;
    assert.match(list, /Licences/);
    assert.doesNotMatch(list, /New licence/);
    const page = (await viewer.get(`/licence?id=${LIC}`)).text;
    assert.doesNotMatch(page, /name="do"/, "no forms");
    assert.doesNotMatch(page, /Show key/);
    const before = sql(`SELECT status FROM licences WHERE public_id = '${LIC}'`);
    assert.equal((await viewer.post("/licence", { id: LIC, do: "status", status: "blocked", reason: "other" })).status, 403);
    assert.equal(sql(`SELECT status FROM licences WHERE public_id = '${LIC}'`), before);
    assert.equal((await viewer.post("/licence", { id: LIC, do: "show_key" })).status, 403);
    assert.equal((await viewer.get("/licences/new")).status, 403);
    assert.equal((await viewer.get("/settings")).status, 403);
    assert.doesNotMatch((await viewer.get("/activity")).text, /Delete activity/);
  });

  test("admins page guards: keep one main admin, cannot remove yourself; removed admins are logged out", async () => {
    const ownerId = sql(`SELECT id FROM admin_users WHERE email = '${ADMIN_EMAIL}'`);
    await admin.get("/admins");
    let r = await admin.follow(await admin.post("/admins", { do: "remove", admin: ownerId }));
    assert.match(r.text, /cannot remove yourself/);
    const vid = sql("SELECT id FROM admin_users WHERE email = 'view@example.com'");
    r = await admin.follow(await admin.post("/admins", { do: "role", admin: vid, role: "manager" }));
    assert.match(r.text, /Role changed/);
    r = await admin.follow(await admin.post("/admins", { do: "remove", admin: vid }));
    assert.match(r.text, /Admin removed/);
    assert.equal((await viewer.get("/")).status, 303, "logged out");
    // A second session of the owner without the unlock cannot manage admins; a replayed code is refused.
    sql(`UPDATE admin_users SET locked_until = NULL, failed_count = 0 WHERE email = '${ADMIN_EMAIL}'`); // locked by section 5
    const b = await loginAs(ADMIN_EMAIL, ADMIN_PASS);
    await b.get("/admins");
    r = await b.follow(await b.post("/admins", { do: "remove", admin: sql("SELECT id FROM admin_users WHERE email = 'mgr@example.com'") }));
    assert.match(r.text, /risky action/);
    const used = Number(sql(`SELECT totp_last_step FROM admin_users WHERE email = '${ADMIN_EMAIL}'`));
    r = await b.follow(await b.post("/unlock", { code: totp(SECRET, used - Math.floor(Date.now() / 30000)), back: "/admins" }));
    assert.match(r.text, /did not match/, "a code already used cannot unlock again");
  });

  test("main admin deletes logs; one entry records the deletion", async () => {
    await admin.get("/activity");
    assert.match((await admin.get("/activity")).text, /Delete activity/);
    let r = await admin.follow(await admin.post("/activity", { older: "30" }));
    assert.match(r.text, /tick the box/);
    r = await admin.follow(await admin.post("/activity", { older: "all", confirm: "1" }));
    assert.match(r.text, /activity entries deleted/);
    assert.equal(auditActions().trim(), "logs_deleted");
    assert.equal((await (await fetch(`${L}/v1/health`)).json()).ok, true, "licence service still works");
  });
});

describe("6. clean run", () => {
  test("no PHP warnings, notices or errors were logged", () => {
    const log = join(home, "yumi-private", "logs", "php-error.log");
    const fileLog = existsSync(log) ? readFileSync(log, "utf8") : "";
    assert.equal(fileLog.trim(), "", fileLog.slice(0, 500));
    assert.deepEqual(phpProblems, []);
  });
});
