// YUMI AI: where YUMI downloads npm packages (its own updates and npm add-ons such as the QQ and WeChat channels).
// In mainland China registry.npmjs.org can take minutes: in R51B the QQ add-on needed 278 s from npmjs.org, close to
// npm's 300 s install limit (R51 hit it), while the China mirror answered in 0.6 s. The mirror serves npm's own
// files (same sha512 fingerprints), so the faster one is used. A registry the user set (env or npmrc) is always kept.
import { findExplicitNpmConfigKeys } from "../infra/npm-install-env.js";

/** YUMI's download servers, China mirror first. */
export const YUMI_REGISTRIES = [
  "https://registry.npmmirror.com",
  "https://registry.npmjs.org",
] as const;

const NPMJS = "https://registry.npmjs.org";

export type AddOnRegistryDeps = {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  /** npm settings the user set explicitly (env or npmrc); injectable for tests. */
  explicitKeys?: (env: NodeJS.ProcessEnv, keys: readonly string[]) => Set<string>;
  timeoutMs?: number;
};

function isYumi(env: NodeJS.ProcessEnv): boolean {
  return env.YUMI_CLI === "1" || env.OPENCLAW_PROFILE?.trim() === "yumi";
}

async function answerMs(
  registry: string,
  fetchImpl: typeof fetch,
  timeoutMs: number,
): Promise<number | null> {
  const started = performance.now();
  try {
    const res = await fetchImpl(`${registry}/yumi-ai`, {
      headers: { accept: "application/vnd.npm.install-v1+json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    await res.body?.cancel();
    return res.status === 200 ? performance.now() - started : null;
  } catch {
    return null;
  }
}

const chosen = new WeakMap<NodeJS.ProcessEnv, Promise<string | null>>();

/**
 * YUMI only: before npm downloads an add-on, set npm_config_registry for this process to the registry that answers
 * fastest here, unless the user chose one. Every npm command of the install inherits it. Decided once per process.
 * Resolves to the registry that was set, or null when nothing changed (not YUMI, the user's own registry, npmjs.org
 * was fastest, or neither answered).
 */
export function ensureYumiAddOnRegistry(deps: AddOnRegistryDeps = {}): Promise<string | null> {
  const env = deps.env ?? process.env;
  if (!isYumi(env)) {
    return Promise.resolve(null);
  }
  let decision = chosen.get(env);
  if (!decision) {
    decision = (async () => {
      const userEnvRegistry = Object.keys(env).some(
        (key) => key.toLowerCase() === "npm_config_registry" && Boolean(env[key]?.trim()),
      );
      if (userEnvRegistry) {
        return null;
      }
      const explicitKeys = deps.explicitKeys ?? findExplicitNpmConfigKeys;
      if (explicitKeys(env, ["registry"]).has("registry")) {
        return null;
      }
      const fetchImpl = deps.fetchImpl ?? fetch;
      const timings = await Promise.all(
        YUMI_REGISTRIES.map(async (registry) => ({
          registry,
          ms: await answerMs(registry, fetchImpl, deps.timeoutMs ?? 8_000),
        })),
      );
      const fastest = timings
        .filter(
          (t): t is { registry: (typeof YUMI_REGISTRIES)[number]; ms: number } => t.ms !== null,
        )
        .toSorted((a, b) => a.ms - b.ms)[0];
      if (!fastest || fastest.registry === NPMJS) {
        return null;
      }
      env.npm_config_registry = `${fastest.registry}/`;
      return fastest.registry;
    })();
    chosen.set(env, decision);
  }
  return decision;
}
