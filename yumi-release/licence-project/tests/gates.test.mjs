// Unit tests for the engine-facing licence gates (src/yumi/licence/gates.ts).
// Run: node --import ./tests/register.mjs --test tests/gates.test.mjs
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";
import * as G from "../client/src/yumi/licence/gates.ts";
import { setLicenceManagerForTests } from "../client/src/yumi/licence/index.ts";

const dir = mkdtempSync(join(tmpdir(), "yumi-gates-"));
let view;
const fake = { current: () => view, status: () => view };
const base = { support: "Email: help@example.com", reason_code: null, plan: "Pro", devices_allowed: 1, paid_until: null, offline_until: null, last_ok: null, licence_id: "l", device_id: "d" };
const allOn = { chat: true, channels: true, automations: true, skills: true };
const active = (features = allOn) => ({ ...base, state: "active", code: "ok", allowed: true, title: "YUMI AI is active", message: "", features });
const locked = () => ({ ...base, state: "locked", code: "suspended", allowed: false, title: "YUMI AI is suspended", message: "Payment overdue.", features: { chat: false, channels: false, automations: false, skills: false } });

before(() => {
  process.env.OPENCLAW_STATE_DIR = join(dir, ".yumi");
  setLicenceManagerForTests(fake);
});
after(() => {
  setLicenceManagerForTests(null);
  rmSync(dir, { recursive: true, force: true });
});

describe("agent runs", () => {
  test("locked → every run blocked with title, reason and support", () => {
    view = locked();
    const b = G.yumiLicenceAgentRunBlock({ trigger: "user" });
    assert.equal(b.blockedBy, "yumi-licence");
    assert.match(b.message, /suspended.*Payment overdue.*help@example\.com/);
  });
  test("active → no block", () => {
    view = active();
    assert.equal(G.yumiLicenceAgentRunBlock({ trigger: "user" }), undefined);
  });
  test("plan switches decide per kind of run", () => {
    view = active({ ...allOn, automations: false, channels: false });
    assert.match(G.yumiLicenceAgentRunBlock({ trigger: "cron" }).message, /scheduled automations/);
    assert.match(G.yumiLicenceAgentRunBlock({ trigger: "heartbeat" }).message, /scheduled automations/);
    assert.match(G.yumiLicenceAgentRunBlock({ channel: "whatsapp" }).message, /messaging channels/);
    assert.equal(G.yumiLicenceAgentRunBlock({ channel: "webchat" }), undefined, "dashboard chat still allowed");
    assert.equal(G.yumiLicenceAgentRunBlock({}), undefined, "CLI chat still allowed");
  });
});

describe("inbound channel messages", () => {
  test("locked → channel messages silenced; dashboard is not silenced (it shows the lock screen)", () => {
    view = locked();
    assert.equal(G.yumiLicenceShouldSilenceInbound("telegram"), true);
    assert.equal(G.yumiLicenceShouldSilenceInbound("webchat"), false);
    assert.equal(G.yumiLicenceShouldSilenceInbound(undefined), false);
  });
  test("channels off in plan → silenced; on → not", () => {
    view = active({ ...allOn, channels: false });
    assert.equal(G.yumiLicenceShouldSilenceInbound("whatsapp"), true);
    view = active();
    assert.equal(G.yumiLicenceShouldSilenceInbound("whatsapp"), false);
  });
});

describe("model calls and installs", () => {
  test("model call throws while locked, passes when active", () => {
    view = locked();
    assert.throws(() => G.yumiLicenceAssertModelCall(), /suspended/);
    view = active();
    assert.doesNotThrow(() => G.yumiLicenceAssertModelCall());
  });
  test("installs blocked when locked or skills switched off", () => {
    view = active({ ...allOn, skills: false });
    assert.match(G.yumiLicenceInstallBlockReason(), /installing skills/);
    view = active();
    assert.equal(G.yumiLicenceInstallBlockReason(), undefined);
  });
  test("a broken licence check fails closed", () => {
    setLicenceManagerForTests({ current: () => { throw new Error("disk"); } });
    assert.match(G.yumiLicenceLockedMessage(), /could not check/);
    assert.throws(() => G.yumiLicenceAssertModelCall());
    setLicenceManagerForTests(fake);
  });
});

describe("AI tool guard", () => {
  const blocked = (tool, params) => G.yumiToolCallBlockReason(tool, params);
  test("licence files are untouchable by any tool, in any spelling", () => {
    view = active();
    const st = join(process.env.OPENCLAW_STATE_DIR, "licence", "state.json");
    assert.match(blocked("read", { path: st }), /licence files are protected/);
    assert.match(blocked("read", { path: "~/.yumi/licence/device.key" }), /licence files/);
    assert.match(blocked("exec", { command: "type %USERPROFILE%\\.yumi\\licence\\state.json" }), /licence files/);
    assert.match(blocked("write", { path: "C:\\Users\\x\\.yumi\\licence\\state.json", content: "{}" }), /licence files/);
    assert.match(blocked("exec", { command: "rm -rf ~/.yumi/licence" }), /licence files/);
  });
  test("program folder: reading allowed, changing blocked", () => {
    view = active();
    assert.equal(blocked("read", { path: "C:\\Users\\x\\AppData\\Roaming\\npm\\node_modules\\yumi-ai\\docs\\README.md" }), undefined);
    assert.match(blocked("edit", { path: "/usr/lib/node_modules/yumi-ai/dist/index.js" }), /program files are protected/);
    assert.match(blocked("exec", { command: "notepad C:\\Users\\x\\AppData\\Roaming\\npm\\node_modules\\yumi-ai\\dist\\gates.js" }), /program files/);
  });
  test("normal work is untouched", () => {
    view = active();
    assert.equal(blocked("exec", { command: "npm install -g yumi-ai@latest" }), undefined);
    assert.equal(blocked("write", { path: join(homedir(), "notes.txt"), content: "licence plate list" }), undefined);
    assert.equal(blocked("read", { path: "/home/u/project/LICENSE" }), undefined);
  });
  test("every tool is blocked while locked", () => {
    view = locked();
    assert.match(blocked("read", { path: "/tmp/a.txt" }), /suspended/);
  });
});
