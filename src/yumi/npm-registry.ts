// YUMI AI: where YUMI downloads npm packages (its own updates and npm add-ons such as the QQ and WeChat channels).
// In mainland China registry.npmjs.org can take minutes: in R51B the QQ add-on needed 278 s from npmjs.org, close to
// npm's 300 s install limit (R51 hit it), while the China mirror answered in 0.6 s. The mirror serves npm's own
// files (same sha512 fingerprints), so the faster one is used. A registry the user set (env or npmrc) is always kept.
import path from "node:path";
import { hasUserNpmConfigKey } from "../infra/npm-install-env.js";

/** YUMI's download servers, China mirror first. */
export const YUMI_REGISTRIES = [
  "https://registry.npmmirror.com",
  "https://registry.npmjs.org",
] as const;

const NPMJS = "https://registry.npmjs.org";

export type AddOnRegistryDecision =
  /** The faster of YUMI's registries; npm_config_registry is set for this process unless it is npmjs.org. */
  | { reason: "fastest"; registry: string }
  /** The user's own npm registry (environment or npmrc) stays. */
  | { reason: "user" }
  /** Neither registry answered: npm's default (npmjs.org) stays. */
  | { reason: "default"; registry: string };

export type AddOnRegistryDeps = {
  env?: NodeJS.ProcessEnv;
  fetchImpl?: typeof fetch;
  /** Whether the user set a registry (environment or npmrc); injectable for tests. */
  userRegistry?: (env: NodeJS.ProcessEnv) => boolean;
  timeoutMs?: number;
};

function isYumi(env: NodeJS.ProcessEnv): boolean {
  return env.YUMI_CLI === "1" || env.OPENCLAW_PROFILE?.trim() === "yumi";
}

/** npm's global npmrc when no prefix is configured: %APPDATA%\npm\etc\npmrc on Windows, <node>/../etc/npmrc else. */
function defaultGlobalNpmrc(env: NodeJS.ProcessEnv): string[] {
  if (process.platform === "win32") {
    const appData = env.APPDATA?.trim();
    return appData ? [path.join(appData, "npm", "etc", "npmrc")] : [];
  }
  return [path.join(path.dirname(path.dirname(process.execPath)), "etc", "npmrc")];
}

function hasUserRegistry(env: NodeJS.ProcessEnv): boolean {
  return hasUserNpmConfigKey(env, "registry", defaultGlobalNpmrc(env));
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

const chosen = new WeakMap<NodeJS.ProcessEnv, Promise<AddOnRegistryDecision | null>>();

/**
 * YUMI only: before npm downloads an add-on, set npm_config_registry for this process to the registry that answers
 * fastest here, unless the user chose one. Every npm command of the install inherits it. Decided once per process.
 * Resolves to the decision, or null outside YUMI.
 */
export function ensureYumiAddOnRegistry(
  deps: AddOnRegistryDeps = {},
): Promise<AddOnRegistryDecision | null> {
  const env = deps.env ?? process.env;
  if (!isYumi(env)) {
    return Promise.resolve(null);
  }
  let decision = chosen.get(env);
  if (!decision) {
    decision = (async (): Promise<AddOnRegistryDecision> => {
      if ((deps.userRegistry ?? hasUserRegistry)(env)) {
        return { reason: "user" };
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
      if (!fastest) {
        return { reason: "default", registry: NPMJS };
      }
      if (fastest.registry !== NPMJS) {
        env.npm_config_registry = `${fastest.registry}/`;
      }
      return { reason: "fastest", registry: fastest.registry };
    })();
    chosen.set(env, decision);
  }
  return decision;
}

/** One line for the add-on install output: where the files come from. */
export function describeAddOnRegistry(decision: AddOnRegistryDecision): string {
  if (decision.reason === "user") {
    return "Downloading from the registry in your npm settings.";
  }
  const host = decision.registry.replace(/^https?:\/\//, "");
  return decision.reason === "fastest" && decision.registry !== NPMJS
    ? `Downloading from ${host} (fastest here).`
    : `Downloading from ${host}.`;
}
