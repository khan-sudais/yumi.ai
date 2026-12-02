import { afterEach, describe, expect, it, vi } from "vitest";
import { resolvePinnedHostnameWithPolicy } from "../infra/net/ssrf.js";

const answers = (...addresses: string[]) =>
  vi.fn(async () =>
    addresses.map((address) => ({ address, family: address.includes(":") ? 6 : 4 })),
  );

describe("YUMI AI with and without a fake-IP VPN (Clash, Surge)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("with such a VPN: a website name answered with 198.18.x.x is reached", async () => {
    vi.stubEnv("YUMI_CLI", "1");
    const pinned = await resolvePinnedHostnameWithPolicy("clawhub.ai", {
      lookupFn: answers("198.18.0.42"),
    });
    expect(pinned.addresses).toEqual(["198.18.0.42"]);
  });

  it("without a VPN nothing changes: public answers pass, home and office addresses stay blocked", async () => {
    vi.stubEnv("YUMI_CLI", "1");
    await expect(
      resolvePinnedHostnameWithPolicy("example.com", { lookupFn: answers("93.184.215.14") }),
    ).resolves.toMatchObject({ addresses: ["93.184.215.14"] });
    for (const address of ["192.168.1.1", "10.0.0.5", "127.0.0.1", "169.254.169.254", "fd00::1"]) {
      await expect(
        resolvePinnedHostnameWithPolicy("router.example.com", { lookupFn: answers(address) }),
      ).rejects.toThrow(/private\/internal\/special-use/);
    }
    // A VPN answer next to a home address is still refused.
    await expect(
      resolvePinnedHostnameWithPolicy("mixed.example.com", {
        lookupFn: answers("198.18.0.42", "192.168.1.1"),
      }),
    ).rejects.toThrow(/private\/internal\/special-use/);
  });

  it("an address written into a link is not a DNS answer and stays blocked", async () => {
    vi.stubEnv("YUMI_CLI", "1");
    await expect(
      resolvePinnedHostnameWithPolicy("198.18.0.42", { lookupFn: answers("198.18.0.42") }),
    ).rejects.toThrow(/private\/internal\/special-use/);
  });

  it("outside YUMI the upstream rule stays (198.18.x.x blocked unless configured)", async () => {
    vi.stubEnv("YUMI_CLI", "");
    vi.stubEnv("OPENCLAW_PROFILE", "");
    await expect(
      resolvePinnedHostnameWithPolicy("clawhub.ai", { lookupFn: answers("198.18.0.42") }),
    ).rejects.toThrow(/private\/internal\/special-use/);
  });
});
