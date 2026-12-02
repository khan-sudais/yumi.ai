// YUMI AI network defaults.

/**
 * VPN apps in "fake IP" mode (Clash, ClashX, Surge, sing-box), common in mainland China, answer every website name
 * with an address in 198.18.0.0/15 and carry the traffic to the real site. The safety filter for outgoing requests
 * treats that range as special-use and blocked every web page, ClawHub and catalog request on such a computer
 * (MAC1). The range is reserved for network benchmarks and is never a home or office device, so YUMI accepts it in
 * DNS answers. Without such a VPN it never appears, and nothing changes.
 */
export function yumiAllowsFakeIpDnsAnswers(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.YUMI_CLI === "1" || env.OPENCLAW_PROFILE?.trim() === "yumi";
}
