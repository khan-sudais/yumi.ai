// TEST STUB ONLY (yumi-licence project). In the engine build this import resolves to the engine's own
// src/config/state-dir.ts, so the licence folder always lives inside the same state folder YUMI uses.
import os from "node:os";
import path from "node:path";

export function resolveStateDir(env: NodeJS.ProcessEnv = process.env): string {
  const override = env.OPENCLAW_STATE_DIR?.trim();
  return override ? override : path.join(os.homedir(), ".openclaw");
}
