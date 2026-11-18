// YUMI AI safety: inside YUMI, the `openclaw` and `yumi` commands always run THIS installation.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
if (process.env.YUMI_CLI === "1") {
  try {
    const shimDir = path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), "yumi-shims");
    if (fs.existsSync(shimDir)) {
      process.env.YUMI_NODE = process.env.YUMI_NODE || process.execPath;
      const parts = (process.env.PATH ?? "").split(path.delimiter).filter((x) => x && path.resolve(x) !== shimDir);
      process.env.PATH = [shimDir, ...parts].join(path.delimiter);
      if (process.platform !== "win32") {
        for (const f of ["openclaw", "yumi"]) { try { fs.chmodSync(path.join(shimDir, f), 0o755); } catch {} }
      }
    }
  } catch {}
}
