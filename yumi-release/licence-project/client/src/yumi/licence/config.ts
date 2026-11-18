// Built-in licence settings. PUBLIC data only (server address + public keys) — safe to ship.
// There is deliberately no config file or environment switch that can change these keys:
// a YUMI with a wrong/empty key list fails closed (licence "invalid" = locked).
//   k1 = live signing key on the licence server (Hostinger, yumi-private/keys/k1.secret)
//   k2 = offline backup key (secret kept only by the owner, on USB) — used if k1 is ever lost
export const LICENCE_SERVER_URL = "https://licence.yumiservices.com";
export const LICENCE_TRUSTED_KEYS: Readonly<Record<string, string>> = Object.freeze({
  k1: "lnSpbh6AvmizV7RRYwJA3F6w1o06y490f82Rbd4iWrE",
  k2: "v6Y_HLWTAn-nLGEKcwwc7zHv49cZegq3nGszWCb0rPk",
});
