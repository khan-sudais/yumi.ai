// Where this YUMI is installed and which version it is, read from its own package.json.
// The background service is started with a fixed environment saved at "gateway install", so an environment
// variable would keep reporting the old version after an update; the package on disk is the truth.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

let found: { root: string | null; name: string | null; version: string | null } | undefined;

function find(): { root: string | null; name: string | null; version: string | null } {
  if (found) return found;
  found = { root: null, name: null, version: null };
  try {
    let dir = dirname(fileURLToPath(import.meta.url));
    for (let i = 0; i < 8; i++) {
      const pkg = join(dir, "package.json");
      if (existsSync(pkg)) {
        const json = JSON.parse(readFileSync(pkg, "utf8"));
        if (json?.name === "yumi-ai" || json?.name === "openclaw") {
          found = {
            root: dir,
            name: json.name,
            version: typeof json.version === "string" ? json.version : null,
          };
          break;
        }
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {
    found = { root: null, name: null, version: null };
  }
  return found;
}

/** YUMI's own program folder (…/node_modules/yumi-ai), found from this compiled file. */
export function yumiInstallRoot(): string | null {
  return find().root;
}

/** Version of the installed yumi-ai package; otherwise YUMI_VERSION (developer runs); otherwise "unknown". */
export function yumiAppVersion(env: NodeJS.ProcessEnv = process.env): string {
  const f = find();
  if (f.name === "yumi-ai" && f.version) return f.version;
  return env.YUMI_VERSION?.trim() || "unknown";
}
