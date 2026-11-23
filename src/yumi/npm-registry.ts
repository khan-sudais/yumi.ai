// YUMI AI: where YUMI downloads npm packages (its own updates and npm add-ons such as the QQ and WeChat channels).
// In mainland China registry.npmjs.org can take minutes: in R51B the QQ add-on needed 278 s from npmjs.org, close to
// npm's 300 s install limit (R51 hit it), while the China mirror answered in 0.6 s. The mirror serves npm's own
// files (same sha512 fingerprints), so the faster one is used. A registry the user set (env or npmrc) is always kept.
import path from "node:path";
import { hasUserNpmConfigKey } from "../infra/npm-install-env.js";
import { createSubsystemLogger } from "../logging/subsystem.js";

// The decision also goes to YUMI's log file: when YUMI runs, the Gateway performs CLI add-on installs and its
// install logger only reports progress, so the log file is where the choice can be seen.
const log = createSubsystemLogger("yumi/add-ons");

/** YUMI's download servers, China mirror first. */
export const YUMI_REGISTRIES = [
  "https://registry.npmmirror.com",
  "https://registry.npmjs.org",
] as const;

const NPMJS = "https://registry.npmjs.org";
const MIRROR = "https://registry.npmmirror.com";

/**
 * Whether this computer's time zone is mainland China. There registry.npmjs.org often answers a small request
 * quickly but downloads slowly (R51B: QQ add-on 278 s), so the China mirror goes first whenever it answers.
 * Windows "China Standard Time" resolves to Asia/Shanghai.
 */
export function inMainlandChinaTimeZone(
  timeZone: string | undefined = Intl.DateTimeFormat().resolvedOptions().timeZone,
): boolean {
  return /^(?:Asia\/(?:Shanghai|Chongqing|Chungking|Harbin|Urumqi|Kashgar)|PRC)$/u.test(
    timeZone ?? "",
  );
}

/** Registry order for YUMI downloads: in mainland China the China mirror first, otherwise the fastest first. */
export function preferredRegistryOrder<T extends { registry: string; ms: number }>(
  answered: readonly T[],
  china: boolean = inMainlandChinaTimeZone(),
): T[] {
  return answered.toSorted((a, b) => {
    if (china && (a.registry === MIRROR) !== (b.registry === MIRROR)) {
      return a.registry === MIRROR ? -1 : 1;
    }
    return a.ms - b.ms;
  });
}

export type AddOnRegistryDecision =
  /** YUMI's preferred registry (China mirror in mainland China, else the fastest); npm_config_registry is set
   * for this process unless it is npmjs.org. */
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
  /** The computer's time zone; injectable for tests. */
  timeZone?: string;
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
        log.info("add-ons download from the registry in the user's npm settings");
        return { reason: "user" };
      }
      const fetchImpl = deps.fetchImpl ?? fetch;
      const timings = await Promise.all(
        YUMI_REGISTRIES.map(async (registry) => ({
          registry,
          ms: await answerMs(registry, fetchImpl, deps.timeoutMs ?? 8_000),
        })),
      );
      const fastest = preferredRegistryOrder(
        timings.filter(
          (t): t is { registry: (typeof YUMI_REGISTRIES)[number]; ms: number } => t.ms !== null,
        ),
        inMainlandChinaTimeZone(deps.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone),
      )[0];
      const answered = timings
        .map(
          (t) =>
            `${t.registry.replace(/^https?:\/\//, "")} ${t.ms === null ? "no answer" : `${Math.round(t.ms)} ms`}`,
        )
        .join(", ");
      if (!fastest) {
        log.info(`add-ons: no registry answered (${answered}); npm's default stays`);
        return { reason: "default", registry: NPMJS };
      }
      if (fastest.registry !== NPMJS) {
        env.npm_config_registry = `${fastest.registry}/`;
      }
      log.info(
        `add-ons download from ${fastest.registry.replace(/^https?:\/\//, "")} (${answered})`,
      );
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
  return decision.registry === MIRROR
    ? `Downloading from ${host} (China mirror).`
    : `Downloading from ${host}.`;
}
