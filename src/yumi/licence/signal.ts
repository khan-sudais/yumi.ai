// YUMI AI licence signal (protocol v1): crypto + verification.
// The licence server signs a small JSON "signal" with its Ed25519 key. YUMI only has PUBLIC keys,
// so nobody (customer, AI agent, fake server) can create or change a valid signal.
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  randomBytes,
  sign,
  verify,
} from "node:crypto";
import type { KeyObject } from "node:crypto";

export type LicenceStatus = "active" | "suspended" | "blocked" | "expired" | "device_removed";
export type LicenceFeature = "chat" | "channels" | "automations" | "skills";
export const LICENCE_FEATURES: readonly LicenceFeature[] = [
  "chat",
  "channels",
  "automations",
  "skills",
];

export interface LicenceSignal {
  v: 1;
  typ: "yumi-licence";
  iss: string;
  lic: string;
  dev: string;
  dfp: string;
  status: LicenceStatus;
  reason_code: string | null;
  message: string | null;
  support: string | null;
  plan: string;
  devices_allowed: number;
  paid_until: number | null;
  offline_until: number;
  check_every: number;
  check_every_locked: number;
  warn_days: number;
  /** Per-plan switches; a missing feature means "on". */
  features?: Partial<Record<LicenceFeature, boolean>>;
  /** Update offer (YUMI 1.1+), read with readUpdateOffer(); YUMI 1.0 ignores it. */
  upd?: unknown;
  seq: number;
  nonce: string;
  iat: number;
}

export const REQUEST_SIG_PREFIX = "YUMI-LIC-v1\n";
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const STATUSES = new Set(["active", "suspended", "blocked", "expired", "device_removed"]);

export function rawToPublicKey(raw: Buffer): KeyObject {
  if (raw.length !== 32) throw new Error("bad key length");
  return createPublicKey({ key: Buffer.concat([SPKI_PREFIX, raw]), format: "der", type: "spki" });
}

export function newDeviceKey(): { privatePem: string; publicRaw: string } {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const der = publicKey.export({ format: "der", type: "spki" });
  return {
    privatePem: privateKey.export({ format: "pem", type: "pkcs8" }).toString(),
    publicRaw: der.subarray(der.length - 32).toString("base64url"),
  };
}

export function publicRawFromPrivatePem(privatePem: string): string {
  const der = createPublicKey(createPrivateKey(privatePem)).export({ format: "der", type: "spki" });
  return der.subarray(der.length - 32).toString("base64url");
}

export function fingerprint(publicRawB64u: string): string {
  return createHash("sha256").update(Buffer.from(publicRawB64u, "base64url")).digest("base64url");
}

export function newNonce(): string {
  return randomBytes(24).toString("base64url");
}

export function signRequest(privatePem: string, path: string, body: string): string {
  const input = Buffer.concat([
    Buffer.from(`${REQUEST_SIG_PREFIX}${path}\n`, "utf8"),
    Buffer.from(body, "utf8"),
  ]);
  return sign(null, input, createPrivateKey(privatePem)).toString("base64url");
}

const isStr = (v: unknown, max: number): v is string => typeof v === "string" && v.length <= max;
const isStrOrNull = (v: unknown, max: number) => v === null || isStr(v, max);
const isInt = (v: unknown): v is number => typeof v === "number" && Number.isSafeInteger(v);

function validPayload(p: any): p is LicenceSignal {
  return (
    p &&
    typeof p === "object" &&
    p.v === 1 &&
    p.typ === "yumi-licence" &&
    isStr(p.iss, 100) &&
    isStr(p.lic, 40) &&
    isStr(p.dev, 40) &&
    isStr(p.dfp, 43) &&
    STATUSES.has(p.status) &&
    isStrOrNull(p.reason_code, 40) &&
    isStrOrNull(p.message, 400) &&
    isStrOrNull(p.support, 500) &&
    isStr(p.plan, 60) &&
    isInt(p.devices_allowed) &&
    (p.paid_until === null || isInt(p.paid_until)) &&
    isInt(p.offline_until) &&
    isInt(p.check_every) &&
    isInt(p.check_every_locked) &&
    isInt(p.warn_days) &&
    (p.features === undefined ||
      (p.features !== null &&
        typeof p.features === "object" &&
        Object.values(p.features).every((x) => typeof x === "boolean"))) &&
    isInt(p.seq) &&
    isStr(p.nonce, 64) &&
    isInt(p.iat)
  );
}

export type VerifyResult = { ok: true; signal: LicenceSignal } | { ok: false; error: string };

/** trustedKeys: { kid: base64url raw Ed25519 public key }. Built into YUMI; never read from user files. */
export function verifySignal(
  token: unknown,
  trustedKeys: Readonly<Record<string, string>>,
): VerifyResult {
  if (typeof token !== "string" || token.length > 4096) return { ok: false, error: "malformed" };
  const [h64, p64, s64] = token.split(".");
  if (
    h64 === undefined ||
    p64 === undefined ||
    s64 === undefined ||
    token.split(".").length !== 3
  ) {
    return { ok: false, error: "malformed" };
  }
  let header: any;
  let payload: any;
  try {
    header = JSON.parse(Buffer.from(h64, "base64url").toString("utf8"));
    payload = JSON.parse(Buffer.from(p64, "base64url").toString("utf8"));
  } catch {
    return { ok: false, error: "malformed" };
  }
  if (!header || header.alg !== "EdDSA" || typeof header.kid !== "string")
    return { ok: false, error: "malformed" };
  const trusted = Object.prototype.hasOwnProperty.call(trustedKeys, header.kid)
    ? trustedKeys[header.kid]
    : undefined;
  if (typeof trusted !== "string") return { ok: false, error: "unknown_key" };
  const sig = Buffer.from(s64, "base64url");
  if (sig.length !== 64) return { ok: false, error: "bad_signature" };
  let good = false;
  try {
    good = verify(
      null,
      Buffer.from(`${h64}.${p64}`, "ascii"),
      rawToPublicKey(Buffer.from(trusted, "base64url")),
      sig,
    );
  } catch {
    good = false;
  }
  if (!good) return { ok: false, error: "bad_signature" };
  if (!validPayload(payload)) return { ok: false, error: "malformed" };
  return { ok: true, signal: payload };
}

/** Re-activation on the same computer: the old device key approves the new one (frees the old seat). */
export function signReplace(oldPrivatePem: string, newPublicRaw: string): string {
  return sign(
    null,
    Buffer.from(`${REQUEST_SIG_PREFIX}replace\n${newPublicRaw}`, "utf8"),
    createPrivateKey(oldPrivatePem),
  ).toString("base64url");
}
