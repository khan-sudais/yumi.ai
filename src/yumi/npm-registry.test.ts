import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  describeAddOnRegistry,
  ensureYumiAddOnRegistry,
  inMainlandChinaTimeZone,
  preferredRegistryOrder,
  YUMI_REGISTRIES,
} from "./npm-registry.js";

const MIRROR = "https://registry.npmmirror.com";
const NPMJS = "https://registry.npmjs.org";

/** Fake registries: each answers after its delay (ms), or fails when the delay is null. */
function fakeFetch(delays: Record<string, number | null>) {
  return vi.fn(async (url: string | URL | Request) => {
    const registry = Object.keys(delays).find((r) => String(url).startsWith(r));
    const delay = registry ? delays[registry] : null;
    if (delay === null || delay === undefined) {
      throw new Error("unreachable");
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
    return new Response("{}", { status: 200 });
  }) as unknown as typeof fetch;
}

const noUserRegistry = () => false;

describe("ensureYumiAddOnRegistry", () => {
  it("is YUMI only: other installs keep npm's own setting", async () => {
    const env: NodeJS.ProcessEnv = {};
    const fetchImpl = fakeFetch({ [MIRROR]: 0, [NPMJS]: 50 });
    await expect(
      ensureYumiAddOnRegistry({ env, fetchImpl, userRegistry: noUserRegistry, timeZone: "UTC" }),
    ).resolves.toBeNull();
    expect(env.npm_config_registry).toBeUndefined();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("uses the China mirror when it answers faster, for every npm command of this process", async () => {
    const env: NodeJS.ProcessEnv = { YUMI_CLI: "1" };
    const fetchImpl = fakeFetch({ [MIRROR]: 0, [NPMJS]: 80 });
    const decision = await ensureYumiAddOnRegistry({
      env,
      fetchImpl,
      userRegistry: noUserRegistry,
      timeZone: "UTC",
    });
    expect(decision).toEqual({ reason: "fastest", registry: MIRROR });
    expect(env.npm_config_registry).toBe(`${MIRROR}/`);
    expect(describeAddOnRegistry(decision!)).toBe(
      "Downloading from registry.npmmirror.com (China mirror).",
    );
    // Decided once per process.
    await ensureYumiAddOnRegistry({
      env,
      fetchImpl,
      userRegistry: noUserRegistry,
      timeZone: "UTC",
    });
    expect(fetchImpl).toHaveBeenCalledTimes(YUMI_REGISTRIES.length);
  });

  it("leaves npm's default when npmjs.org is faster or nothing answers", async () => {
    const cases: Array<[Record<string, number | null>, string]> = [
      [{ [MIRROR]: 80, [NPMJS]: 0 }, "fastest"],
      [{ [MIRROR]: null, [NPMJS]: 0 }, "fastest"],
      [{ [MIRROR]: null, [NPMJS]: null }, "default"],
    ];
    for (const [delays, reason] of cases) {
      const env: NodeJS.ProcessEnv = { OPENCLAW_PROFILE: "yumi" };
      const decision = await ensureYumiAddOnRegistry({
        env,
        fetchImpl: fakeFetch(delays),
        userRegistry: noUserRegistry,
        timeZone: "UTC",
      });
      expect(decision).toEqual({ reason, registry: NPMJS });
      expect(env.npm_config_registry).toBeUndefined();
      expect(describeAddOnRegistry(decision!)).toBe("Downloading from registry.npmjs.org.");
    }
  });

  it("keeps a registry the user set in the environment or npmrc, read without starting npm", async () => {
    const dir = mkdtempSync(join(tmpdir(), "yumi-npmrc-"));
    try {
      const fetchImpl = fakeFetch({ [MIRROR]: 0, [NPMJS]: 80 });
      const fromEnv: NodeJS.ProcessEnv = {
        YUMI_CLI: "1",
        NPM_CONFIG_REGISTRY: "https://npm.example.com/",
      };
      await expect(ensureYumiAddOnRegistry({ env: fromEnv, fetchImpl })).resolves.toEqual({
        reason: "user",
      });

      const withRegistry = join(dir, "with.npmrc");
      writeFileSync(withRegistry, "fund=false\nregistry=https://npm.example.com/\n");
      const fromNpmrc: NodeJS.ProcessEnv = { YUMI_CLI: "1", NPM_CONFIG_USERCONFIG: withRegistry };
      const kept = await ensureYumiAddOnRegistry({ env: fromNpmrc, fetchImpl });
      expect(kept).toEqual({ reason: "user" });
      expect(fromNpmrc.npm_config_registry).toBeUndefined();
      expect(describeAddOnRegistry(kept!)).toBe(
        "Downloading from the registry in your npm settings.",
      );
      expect(fetchImpl).not.toHaveBeenCalled();

      // An npmrc without a registry line does not count.
      const without = join(dir, "without.npmrc");
      writeFileSync(without, "fund=false\n");
      const plain: NodeJS.ProcessEnv = { YUMI_CLI: "1", NPM_CONFIG_USERCONFIG: without };
      await expect(
        ensureYumiAddOnRegistry({ env: plain, fetchImpl, timeZone: "UTC" }),
      ).resolves.toEqual({
        reason: "fastest",
        registry: MIRROR,
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("in mainland China uses the China mirror whenever it answers, even when npmjs.org answers faster", async () => {
    const env: NodeJS.ProcessEnv = { YUMI_CLI: "1" };
    const decision = await ensureYumiAddOnRegistry({
      env,
      fetchImpl: fakeFetch({ [MIRROR]: 80, [NPMJS]: 0 }),
      userRegistry: noUserRegistry,
      timeZone: "Asia/Shanghai",
    });
    expect(decision).toEqual({ reason: "fastest", registry: MIRROR });
    expect(env.npm_config_registry).toBe(`${MIRROR}/`);
    // A mirror that does not answer is never chosen.
    const noMirror: NodeJS.ProcessEnv = { YUMI_CLI: "1" };
    await expect(
      ensureYumiAddOnRegistry({
        env: noMirror,
        fetchImpl: fakeFetch({ [MIRROR]: null, [NPMJS]: 0 }),
        userRegistry: noUserRegistry,
        timeZone: "Asia/Shanghai",
      }),
    ).resolves.toEqual({ reason: "fastest", registry: NPMJS });
  });
});

describe("preferredRegistryOrder", () => {
  it("puts the China mirror first in mainland China, otherwise the fastest first", () => {
    const answered = [
      { registry: MIRROR, ms: 300 },
      { registry: NPMJS, ms: 50 },
      { registry: "https://npm.example.com", ms: 10 },
    ];
    expect(preferredRegistryOrder(answered, true).map((a) => a.registry)).toEqual([
      MIRROR,
      "https://npm.example.com",
      NPMJS,
    ]);
    expect(preferredRegistryOrder(answered, false).map((a) => a.registry)).toEqual([
      "https://npm.example.com",
      NPMJS,
      MIRROR,
    ]);
    expect(inMainlandChinaTimeZone("Asia/Shanghai")).toBe(true);
    expect(inMainlandChinaTimeZone("Asia/Hong_Kong")).toBe(false);
    expect(inMainlandChinaTimeZone("Europe/Berlin")).toBe(false);
  });
});
