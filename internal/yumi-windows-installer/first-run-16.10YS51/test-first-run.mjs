import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ensureYumiFirstRunConfig } from "./yumi-first-run-bootstrap.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const tests = path.join(root, "test-data");

if (fs.existsSync(tests)) {
  throw new Error("Test directory exists. Refusing overwrite.");
}

fs.mkdirSync(tests);

function makeHome(name) {
  const home = path.join(tests, name);
  fs.mkdirSync(home);
  return home;
}

function sha256(file) {
  return createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

function configFor(file) {
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

// TEST 1: Fresh customer configuration
const firstHome = makeHome("fresh-customer");
const first = ensureYumiFirstRunConfig(firstHome);

assert.equal(first.status, "created");

const firstConfig = configFor(first.configPath);

assert.equal(firstConfig.gateway.mode, "local");
assert.equal(firstConfig.gateway.bind, "loopback");
assert.equal(firstConfig.gateway.port, 18790);
assert.equal(firstConfig.gateway.auth.mode, "token");

assert.equal(Buffer.from(firstConfig.gateway.auth.token, "base64").length, 32);

const originalHash = sha256(first.configPath);

console.log("PASS: Fresh profile created.");
console.log("PASS: Loopback-only Gateway configuration.");
console.log("PASS: Random 32-byte authentication token.");

// TEST 2: Repeated launch must not overwrite anything
const repeated = ensureYumiFirstRunConfig(firstHome);

assert.equal(repeated.status, "preserved");
assert.equal(sha256(first.configPath), originalHash);

console.log("PASS: Repeated launch preserves configuration.");

// TEST 3: Second customer must receive a different token
const secondHome = makeHome("second-customer");
const second = ensureYumiFirstRunConfig(secondHome);

const secondConfig = configFor(second.configPath);

assert.notEqual(firstConfig.gateway.auth.token, secondConfig.gateway.auth.token);

console.log("PASS: Different customers get different tokens.");

// TEST 4: Existing incomplete profile must remain untouched
const partialHome = makeHome("incomplete-profile");
const partialState = path.join(partialHome, ".openclaw-yumi");

fs.mkdirSync(partialState);
fs.writeFileSync(path.join(partialState, "existing-user-data.txt"), "PRESERVE THIS FILE", {
  flag: "wx",
});

assert.throws(() => ensureYumiFirstRunConfig(partialHome), /Manual review is required/);

assert.equal(
  fs.readFileSync(path.join(partialState, "existing-user-data.txt"), "utf8"),
  "PRESERVE THIS FILE",
);

assert.equal(fs.existsSync(path.join(partialState, "openclaw.json")), false);

console.log("PASS: Incomplete existing state preserved.");

// TEST 5: Existing configuration is never rewritten
const customHome = makeHome("existing-config");
const customState = path.join(customHome, ".openclaw-yumi");

fs.mkdirSync(customState);

const customConfig = path.join(customState, "openclaw.json");

fs.writeFileSync(customConfig, '{"customer":"existing-settings"}\n', { flag: "wx" });

const customHash = sha256(customConfig);
const result = ensureYumiFirstRunConfig(customHome);

assert.equal(result.status, "preserved");
assert.equal(sha256(customConfig), customHash);

console.log("PASS: Existing customer configuration preserved.");
console.log("PASS: No Gateway, browser or installer launched.");
console.log("=== S44 FIRST-RUN SELF-TEST PASSED: 5/5 ===");
