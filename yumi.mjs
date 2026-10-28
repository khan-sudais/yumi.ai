#!/usr/bin/env node
import os from "node:os";
import path from "node:path";

process.env.YUMI_CLI = "1";
process.env.OPENCLAW_DISABLE_CLI_STARTUP_HELP_FAST_PATH = "1";

const yumiStateDir = path.join(os.homedir(), ".openclaw-yumi");

process.env.OPENCLAW_PROFILE = "yumi";
process.env.OPENCLAW_STATE_DIR = yumiStateDir;
process.env.OPENCLAW_CONFIG_PATH = path.join(yumiStateDir, "openclaw.json");
process.env.OPENCLAW_GATEWAY_PORT = "18790";

await import("./openclaw.mjs");
