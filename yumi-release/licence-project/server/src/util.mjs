// Shared helpers: encoding, Ed25519, licence-key format, ids.
import { createHash, createPublicKey, randomBytes, sign, verify } from "node:crypto";

export const PROTOCOL_VERSION = 1;
export const REQUEST_SIG_PREFIX = "YUMI-LIC-v1\n";

export const b64u = (buf) => Buffer.from(buf).toString("base64url");
export const fromB64u = (s) => Buffer.from(s, "base64url");
export const sha256hex = (data) => createHash("sha256").update(data).digest("hex");
export const sha256b64u = (data) => createHash("sha256").update(data).digest("base64url");

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

/** Raw 32-byte Ed25519 public key -> KeyObject (throws on bad input). */
export function publicKeyFromRaw(raw) {
  if (!Buffer.isBuffer(raw) || raw.length !== 32) throw new Error("bad public key length");
  return createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, raw]), format: "der", type: "spki" });
}

export function rawFromPublicKey(keyObject) {
  const der = keyObject.export({ format: "der", type: "spki" });
  return der.subarray(der.length - 32);
}

/** Device request signature = Ed25519 over PREFIX + path + "\n" + raw body bytes. */
export function requestSigningInput(path, bodyBuf) {
  return Buffer.concat([Buffer.from(`${REQUEST_SIG_PREFIX}${path}\n`, "utf8"), bodyBuf]);
}

export function verifyRequestSignature(rawPublicKey, path, bodyBuf, sigB64u) {
  if (typeof sigB64u !== "string" || sigB64u.length < 80 || sigB64u.length > 100) return false;
  try {
    const sig = fromB64u(sigB64u);
    if (sig.length !== 64) return false;
    return verify(null, requestSigningInput(path, bodyBuf), publicKeyFromRaw(rawPublicKey), sig);
  } catch {
    return false;
  }
}

/** Re-activation on the same computer: the OLD device key signs the NEW device public key. */
export function verifyReplaceSignature(oldRawPublicKey, newPublicKeyB64u, sigB64u) {
  if (typeof sigB64u !== "string" || sigB64u.length < 80 || sigB64u.length > 100) return false;
  try {
    const sig = fromB64u(sigB64u);
    if (sig.length !== 64) return false;
    return verify(null, Buffer.from(`${REQUEST_SIG_PREFIX}replace\n${newPublicKeyB64u}`, "utf8"), publicKeyFromRaw(oldRawPublicKey), sig);
  } catch {
    return false;
  }
}

/** Compact JWS (EdDSA). */
export function signJws(payload, privateKey, kid) {
  const header = b64u(JSON.stringify({ alg: "EdDSA", typ: "JWT", kid }));
  const body = b64u(JSON.stringify(payload));
  const sig = sign(null, Buffer.from(`${header}.${body}`, "ascii"), privateKey);
  return `${header}.${body}.${b64u(sig)}`;
}

// ---- Licence keys: YUMI-XXXXX-XXXXX-XXXXX-XXXXX (Crockford base32, 100 bits) ----
const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

export function randomCrockford(n) {
  const bytes = randomBytes(n);
  let out = "";
  for (let i = 0; i < n; i++) out += CROCKFORD[bytes[i] & 31];
  return out;
}

export function generateLicenceKey() {
  const s = randomCrockford(20);
  return `YUMI-${s.slice(0, 5)}-${s.slice(5, 10)}-${s.slice(10, 15)}-${s.slice(15, 20)}`;
}

/** Returns the 20-char core or null. Accepts lower case, spaces, missing dashes, I/L->1, O->0. */
export function normalizeLicenceKey(input) {
  if (typeof input !== "string" || input.length > 64) return null;
  let s = input.toUpperCase().replace(/[\s-]/g, "");
  if (s.startsWith("YUMI")) s = s.slice(4);
  s = s.replace(/[IL]/g, "1").replace(/O/g, "0");
  if (s.length !== 20) return null;
  for (const ch of s) if (!CROCKFORD.includes(ch)) return null;
  return s;
}

export const licenceKeyHash = (core) => sha256hex(`yumi-key-v1:${core}`);
export const licenceKeyHint = (core) => `YUMI-${core.slice(0, 5)}-…-${core.slice(15, 20)}`;

export const newPublicId = (prefix) => `${prefix}_${randomCrockford(16).toLowerCase()}`;
export const isPublicId = (s, prefix) => typeof s === "string" && new RegExp(`^${prefix}_[0-9a-hjkmnp-tv-z]{16}$`).test(s);

/** Plain one-line text, control characters removed, length capped. */
export function cleanText(v, max) {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f\u2028\u2029]/g, " ").trim();
  return s.length === 0 ? null : s.slice(0, max);
}

export const toUnix = (d) => (d ? Math.floor(new Date(d).getTime() / 1000) : null);
