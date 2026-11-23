import { describe, expect, it, vi } from "vitest";
import { ensureYumiAddOnRegistry, YUMI_REGISTRIES } from "./npm-registry.js";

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

const noUserRegistry = () => new Set<string>();

describe("ensureYumiAddOnRegistry", () => {
  it("is YUMI only: other installs keep npm's own setting", async () => {
    const env: NodeJS.ProcessEnv = {};
    const fetchImpl = fakeFetch({ [MIRROR]: 0, [NPMJS]: 50 });
    await expect(
      ensureYumiAddOnRegistry({ env, fetchImpl, explicitKeys: noUserRegistry }),
    ).resolves.toBeNull();
    expect(env.npm_config_registry).toBeUndefined();
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("uses the China mirror when it answers faster, for every npm command of this process", async () => {
    const env: NodeJS.ProcessEnv = { YUMI_CLI: "1" };
    const fetchImpl = fakeFetch({ [MIRROR]: 0, [NPMJS]: 80 });
    await expect(
      ensureYumiAddOnRegistry({ env, fetchImpl, explicitKeys: noUserRegistry }),
    ).resolves.toBe(MIRROR);
    expect(env.npm_config_registry).toBe(`${MIRROR}/`);
    // Decided once per process.
    await ensureYumiAddOnRegistry({ env, fetchImpl, explicitKeys: noUserRegistry });
    expect(fetchImpl).toHaveBeenCalledTimes(YUMI_REGISTRIES.length);
  });

  it("leaves npm's default when npmjs.org is faster or the mirror does not answer", async () => {
    for (const delays of [
      { [MIRROR]: 80, [NPMJS]: 0 },
      { [MIRROR]: null, [NPMJS]: 0 },
      { [MIRROR]: null, [NPMJS]: null },
    ]) {
      const env: NodeJS.ProcessEnv = { OPENCLAW_PROFILE: "yumi" };
      await expect(
        ensureYumiAddOnRegistry({
          env,
          fetchImpl: fakeFetch(delays),
          explicitKeys: noUserRegistry,
        }),
      ).resolves.toBeNull();
      expect(env.npm_config_registry).toBeUndefined();
    }
  });

  it("keeps a registry the user chose (environment or npmrc) and does not probe", async () => {
    const fetchImpl = fakeFetch({ [MIRROR]: 0, [NPMJS]: 80 });
    const fromEnv: NodeJS.ProcessEnv = {
      YUMI_CLI: "1",
      NPM_CONFIG_REGISTRY: "https://npm.example.com/",
    };
    await expect(
      ensureYumiAddOnRegistry({ env: fromEnv, fetchImpl, explicitKeys: noUserRegistry }),
    ).resolves.toBeNull();
    expect(fromEnv.npm_config_registry).toBeUndefined();
    const fromNpmrc: NodeJS.ProcessEnv = { YUMI_CLI: "1" };
    await expect(
      ensureYumiAddOnRegistry({
        env: fromNpmrc,
        fetchImpl,
        explicitKeys: () => new Set(["registry"]),
      }),
    ).resolves.toBeNull();
    expect(fromNpmrc.npm_config_registry).toBeUndefined();
    expect(fetchImpl).not.toHaveBeenCalled();
  });
});
