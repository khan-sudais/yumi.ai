#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

// YUMI AI launcher: runs the bundled engine with YUMI's own profile, data folder and defaults.
process.env.YUMI_CLI = "1";
process.env.OPENCLAW_DISABLE_CLI_STARTUP_HELP_FAST_PATH = "1";
process.env.OPENCLAW_PROFILE = "yumi";

const runningAsService = Boolean(process.env.OPENCLAW_SERVICE_MARKER?.trim());
if (!runningAsService || !process.env.OPENCLAW_STATE_DIR?.trim()) {
  // Never inherit the original OpenClaw folder. Override only with YUMI_STATE_DIR / YUMI_CONFIG_PATH.
  const yumiStateDir = process.env.YUMI_STATE_DIR?.trim() || path.join(os.homedir(), ".yumi");
  process.env.OPENCLAW_STATE_DIR = yumiStateDir;
  process.env.OPENCLAW_CONFIG_PATH =
    process.env.YUMI_CONFIG_PATH?.trim() || path.join(yumiStateDir, "openclaw.json");
}
if (!runningAsService) {
  // Port: YUMI_GATEWAY_PORT, else config gateway.port, else YUMI default 18790.
  const yumiPort = process.env.YUMI_GATEWAY_PORT?.trim();
  if (yumiPort) {
    process.env.OPENCLAW_GATEWAY_PORT = yumiPort;
  } else {
    delete process.env.OPENCLAW_GATEWAY_PORT;
  }
}

if (!process.env.YUMI_VERSION) {
  try {
    const pkg = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8"));
    if (pkg.name === "yumi-ai" && typeof pkg.version === "string") {
      process.env.YUMI_VERSION = pkg.version;
    }
  } catch {
    // Version display falls back to the engine version.
  }
}

await import("./openclaw.mjs");
