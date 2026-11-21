// Turns database rows into the signed "licence signal" YUMI receives.
// This is the ONLY place that decides what a customer's YUMI may do.
import { PROTOCOL_VERSION, signJws, toUnix } from "./util.mjs";

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const intSetting = (settings, name, dflt) => {
  const n = Number.parseInt(settings.get(name) ?? "", 10);
  return Number.isFinite(n) ? n : dflt;
};

export const FEATURES = ["chat", "channels", "automations", "skills"];

/** Per-plan switches (licences.features JSON). Missing/NULL = on. */
export function resolveFeatures(raw) {
  let obj = raw;
  if (typeof raw === "string") {
    try {
      obj = JSON.parse(raw);
    } catch {
      obj = null;
    }
  }
  const out = {};
  for (const f of FEATURES) out[f] = !(obj && typeof obj === "object" && obj[f] === false);
  return out;
}

export function computeStatus({ licence, device, rank, reasons, now }) {
  const text = (code, custom) => custom || reasons.get(code)?.message || reasons.get("other")?.message || null;

  if (licence.status === "blocked") {
    const code = licence.reason_code || "other";
    return { status: "blocked", reason_code: code, message: text(code, licence.message) };
  }
  if (licence.status === "suspended") {
    const code = licence.reason_code || "suspended_by_admin";
    return { status: "suspended", reason_code: code, message: text(code, licence.message) };
  }
  if (device.status === "removed") {
    const code = device.reason_code || "device_removed";
    return { status: "device_removed", reason_code: code, message: text(code, device.message) };
  }
  if (device.status === "deactivated") {
    return {
      status: "device_removed",
      reason_code: "device_removed",
      message: "YUMI AI was deactivated on this computer. Enter your licence key to activate it again.",
    };
  }
  if (rank > licence.devices_allowed) {
    return { status: "suspended", reason_code: "device_limit", message: text("device_limit", null) };
  }
  if (licence.paid_until && new Date(licence.paid_until).getTime() <= now) {
    return { status: "expired", reason_code: "plan_ended", message: text("plan_ended", null) };
  }
  return { status: "active", reason_code: null, message: null };
}

const VERSION_RE = /^\d{1,4}\.\d{1,4}\.\d{1,6}(-[0-9A-Za-z.-]{1,20})?$/;
export const isYumiVersion = (v) => typeof v === "string" && v.length <= 32 && VERSION_RE.test(v);
const INTEGRITY_RE = /^sha512-[A-Za-z0-9+/]{86}==$/;

/** "YUMI AI updates" settings -> the signed offer (same rules as the PHP edition). */
export function updateOffer(settings) {
  const latest = settings.get("update_latest") ?? "";
  const integrity = settings.get("update_integrity") ?? "";
  if (!isYumiVersion(latest) || !INTEGRITY_RE.test(integrity)) return null;
  const min = settings.get("update_min") ?? "";
  const note = (k) => {
    const v = (settings.get(k) ?? "").trim();
    return v === "" ? null : [...v].slice(0, 300).join("");
  };
  return { latest, integrity, min: isYumiVersion(min) ? min : null, notes_en: note("update_notes_en"), notes_zh: note("update_notes_zh") };
}

// YUMI 1.0 refuses signal tokens longer than 4096 characters: drop the notes first, then the offer.
export const SIGNAL_PAYLOAD_MAX_BYTES = 2800;
export function fitUpdateOffer(payload, upd) {
  for (const candidate of [upd, { ...upd, notes_en: null, notes_zh: null }]) {
    const tryPayload = { ...payload, upd: candidate };
    if (Buffer.byteLength(JSON.stringify(tryPayload)) <= SIGNAL_PAYLOAD_MAX_BYTES) return tryPayload;
  }
  return payload;
}

export function buildSignal({ licence, device, rank, reasons, settings, now, seq, nonce, issuer }) {
  const st = computeStatus({ licence, device, rank, reasons, now });
  const nowS = Math.floor(now / 1000);
  // Offline time: a licence with a paid-until date works offline until that date (setting offline_until_paid, default on);
  // otherwise the licence's own offline hours. YUMI still stops on the paid-until date, even offline.
  let offlineUntil = nowS + clamp(licence.offline_grace_hours, 1, 8760) * 3600;
  const paidS = toUnix(licence.paid_until);
  if (st.status === "active" && paidS !== null && paidS > offlineUntil && intSetting(settings, "offline_until_paid", 1) === 1) offlineUntil = paidS;
  const payload = {
    v: PROTOCOL_VERSION,
    typ: "yumi-licence",
    iss: issuer,
    lic: licence.public_id,
    dev: device.public_id,
    dfp: device.key_fp,
    status: st.status,
    reason_code: st.reason_code,
    message: st.message,
    support: settings.get("support_contact") || null,
    plan: licence.plan_name,
    devices_allowed: licence.devices_allowed,
    paid_until: toUnix(licence.paid_until),
    offline_until: offlineUntil,
    check_every: clamp(licence.check_every_minutes, 5, 1440) * 60,
    check_every_locked: clamp(intSetting(settings, "locked_check_minutes", 5), 1, 60) * 60,
    warn_days: clamp(intSetting(settings, "warn_days", 7), 0, 60),
    features: resolveFeatures(licence.features),
    seq,
    nonce,
    iat: nowS,
  };
  const upd = updateOffer(settings);
  return upd ? fitUpdateOffer(payload, upd) : payload;
}

export function signSignal(payload, signer) {
  return signJws(payload, signer.privateKey, signer.kid);
}
