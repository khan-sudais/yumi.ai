#!/usr/bin/env node
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

// YUMI AI launcher: runs the bundled engine with YUMI's own profile, data folder and defaults.
process.env.YUMI_CLI = "1";
process.env.OPENCLAW_DISABLE_CLI_STARTUP_HELP_FAST_PATH = "1";
process.env.OPENCLAW_PROFILE = "yumi";
// Upstream auto-update and its "latest version" check (telemetry.openclaw.ai) stay off: YUMI updates itself
// through `yumi update` (same as the background service, see src/daemon/service-env.ts).
process.env.OPENCLAW_NO_AUTO_UPDATE = "1";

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

// Always this package's own version: a YUMI_VERSION inherited from another (older) YUMI process, for example
// the updater, must not make a freshly installed version report the old number.
try {
  const pkg = JSON.parse(fs.readFileSync(new URL("./package.json", import.meta.url), "utf8"));
  if (pkg.name === "yumi-ai" && typeof pkg.version === "string") {
    process.env.YUMI_VERSION = pkg.version;
  }
} catch {
  // Version display falls back to the engine version.
}

// YUMI AI safety: inside YUMI, the `openclaw` and `yumi` commands always run THIS installation,
// so YUMI can never operate a separate OpenClaw install on the same computer.
const yumiShimDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "yumi-shims");
if (fs.existsSync(yumiShimDir)) {
  process.env.YUMI_NODE = process.execPath;
  const yumiPathParts = (process.env.PATH ?? "").split(path.delimiter).filter((x) => x && path.resolve(x) !== yumiShimDir);
  process.env.PATH = [yumiShimDir, ...yumiPathParts].join(path.delimiter);
  if (process.platform !== "win32") {
    for (const f of ["openclaw", "yumi"]) {
      try { fs.chmodSync(path.join(yumiShimDir, f), 0o755); } catch {}
    }
  }
}

await import("./openclaw.mjs");
