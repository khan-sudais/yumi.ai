import path from "node:path";
import { normalizeLowercaseStringOrEmpty } from "@openclaw/normalization-core/string-coerce";
import { resolveRequiredHomeDir } from "../infra/home-dir.js";

const PROFILE_NAME_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

export function isValidProfileName(value: string): boolean {
  return PROFILE_NAME_RE.test(value);
}

export function normalizeProfileName(raw?: string | null): string | null {
  const profile = raw?.trim();
  if (!profile) {
    return null;
  }
  if (normalizeLowercaseStringOrEmpty(profile) === "default") {
    return null;
  }
  if (!isValidProfileName(profile)) {
    return null;
  }
  return profile;
}

/** Resolve the canonical home-scoped state root for a validated CLI profile. */
function resolveProfileStateDirBase(
  profile: string,
  env: NodeJS.ProcessEnv,
  homedir: () => string,
): string {
  const trimmed = profile.trim();
  if (!isValidProfileName(trimmed)) {
    throw new Error(`Invalid profile name: ${JSON.stringify(profile)}`);
  }
  const suffix = normalizeLowercaseStringOrEmpty(trimmed) === "default" ? "" : `-${trimmed}`;
  return path.join(resolveRequiredHomeDir(env, homedir), `.openclaw${suffix}`);
}

/** YUMI: the "yumi" profile keeps its data in ~/.yumi (next to the default profile folder). */
export function resolveProfileStateDir(
  ...args: Parameters<typeof resolveProfileStateDirBase>
): ReturnType<typeof resolveProfileStateDirBase> {
  const dir = resolveProfileStateDirBase(...args);
  if (typeof dir === "string" && normalizeProfileName(args[0] as string) === "yumi") {
    return path.join(path.dirname(dir), ".yumi") as ReturnType<typeof resolveProfileStateDirBase>;
  }
  return dir;
}
