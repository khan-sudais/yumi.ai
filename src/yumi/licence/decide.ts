// Pure decision: given the stored signal and the (server-corrected) time, may YUMI work right now?
// No network here — this is what makes YUMI stop by itself at the paid-until date even when offline.
import { LICENCE_FEATURES } from "./signal.js";
import type { LicenceFeature, LicenceSignal } from "./signal.js";
import type { StoredState } from "./store.js";
import { compareVersions, isYumiVersion, readUpdateOffer } from "./update-offer.js";

export type LicenceState = "active" | "grace" | "locked";
export type LicenceCode =
  | "ok"
  | "expiring_soon"
  | "offline"
  | "not_activated"
  | "suspended"
  | "blocked"
  | "expired"
  | "device_removed"
  | "offline_too_long"
  | "clock_changed"
  | "update_required"
  | "invalid";

/** The seller's update offer as it applies to this YUMI (null = no offer, or this YUMI's version is unknown). */
export interface UpdateView {
  current: string;
  latest: string;
  integrity: string;
  min: string | null;
  notes_en: string | null;
  notes_zh: string | null;
  /** A newer version is offered. */
  available: boolean;
  /** This version is below the seller's minimum. */
  required: boolean;
}

export interface LicenceView {
  state: LicenceState;
  code: LicenceCode;
  allowed: boolean;
  title: string;
  message: string;
  support: string | null;
  reason_code: string | null;
  plan: string | null;
  devices_allowed: number | null;
  paid_until: number | null;
  offline_until: number | null;
  last_ok: number | null;
  licence_id: string | null;
  device_id: string | null;
  /** What the plan includes (all false while locked). */
  features: Record<LicenceFeature, boolean>;
  update: UpdateView | null;
}

/** How far the clock may go backwards (seconds) before YUMI asks for an online check. */
export const CLOCK_TOLERANCE_S = 300;

export function formatDate(unixS: number): string {
  return new Date(unixS * 1000).toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export interface DecideInput {
  /** Server-corrected current time, unix seconds. */
  now: number;
  state: StoredState | null;
  /** The verified signal from state.token, or null. */
  signal: LicenceSignal | null;
  /** true when state.json exists but is damaged, or its signal failed verification. */
  invalid: boolean;
  /** This YUMI's version (from its installed package); unknown = no update offer and never an update lock. */
  appVersion?: string | null;
}

function updateView(
  signal: LicenceSignal | null,
  appVersion: string | null | undefined,
): UpdateView | null {
  if (!signal || !isYumiVersion(appVersion)) return null;
  const offer = readUpdateOffer(signal.upd);
  if (!offer) return null;
  return {
    current: appVersion,
    ...offer,
    available: compareVersions(offer.latest, appVersion) > 0,
    required: offer.min !== null && compareVersions(appVersion, offer.min) < 0,
  };
}

export function decide(input: DecideInput): LicenceView {
  const { now, state, signal } = input;
  const base = {
    support: signal?.support ?? null,
    reason_code: signal?.reason_code ?? null,
    plan: signal?.plan ?? null,
    devices_allowed: signal?.devices_allowed ?? null,
    paid_until: signal?.paid_until ?? null,
    offline_until: signal?.offline_until ?? null,
    last_ok: state?.last_ok ?? null,
    licence_id: state?.licence_id ?? null,
    device_id: state?.device_id ?? null,
    features: Object.fromEntries(
      LICENCE_FEATURES.map((f) => [f, signal?.features?.[f] !== false]),
    ) as Record<LicenceFeature, boolean>,
    update: updateView(signal, input.appVersion),
  };
  const locked = (code: LicenceCode, title: string, message: string): LicenceView => ({
    ...base,
    features: Object.fromEntries(LICENCE_FEATURES.map((f) => [f, false])) as Record<
      LicenceFeature,
      boolean
    >,
    state: "locked",
    code,
    allowed: false,
    title,
    message,
  });

  if (input.invalid) {
    return locked(
      "invalid",
      "Licence data problem",
      "The licence data on this computer is damaged or was changed. Click “Check again”, or enter your licence key again.",
    );
  }
  if (!state || !signal) {
    return locked(
      "not_activated",
      "Activate YUMI AI",
      "Enter your licence key to start using YUMI AI.",
    );
  }

  // Clock moved back (to stretch the paid-until date or offline time)?
  if (now < Math.max(state.high_water, signal.iat) - CLOCK_TOLERANCE_S) {
    return locked(
      "clock_changed",
      "Check your computer’s date and time",
      "This computer’s clock was moved back. Set the correct date and time, connect to the internet, then click “Check again”.",
    );
  }

  // Server decision (blocked / suspended / expired / device removed) — reason chosen in the admin panel.
  switch (signal.status) {
    case "blocked":
      return locked(
        "blocked",
        "YUMI AI is blocked",
        signal.message || "Your YUMI AI licence is blocked. Please contact support.",
      );
    case "suspended":
      return locked(
        "suspended",
        "YUMI AI is suspended",
        signal.message || "Your YUMI AI licence is suspended. Please contact support.",
      );
    case "expired":
      return locked(
        "expired",
        "Your YUMI AI plan has ended",
        signal.message || "Your YUMI AI plan has ended. Please renew to continue.",
      );
    case "device_removed":
      return locked(
        "device_removed",
        "This computer was removed from your licence",
        signal.message || "This computer was removed from your YUMI AI licence.",
      );
    default:
      break;
  }

  // Local paid-until date: enforced here even with no internet.
  if (signal.paid_until !== null && now >= signal.paid_until) {
    return locked(
      "expired",
      "Your YUMI AI plan has ended",
      `Your YUMI AI plan ended on ${formatDate(signal.paid_until)}. Please renew to continue.`,
    );
  }
  // Could not reach the licence server for too long.
  if (now >= signal.offline_until) {
    return locked(
      "offline_too_long",
      "Licence check needed",
      `YUMI AI could not reach the licence server since ${formatDate(state.last_ok)}. Connect to the internet, then click “Check again”.`,
    );
  }

  // Seller's minimum version. Only after a successful online check: an offline computer cannot update, so it keeps working.
  if (base.update?.required && !state.last_attempt_failed) {
    return locked(
      "update_required",
      "Update required",
      `This version of YUMI AI (${base.update.current}) can no longer be used. Update to ${base.update.latest} to continue.`,
    );
  }

  if (state.last_attempt_failed) {
    return {
      ...base,
      state: "grace",
      code: "offline",
      allowed: true,
      title: "Working offline",
      message: `YUMI AI cannot reach the licence server right now. It keeps working until ${formatDate(signal.offline_until)}.`,
    };
  }
  if (
    signal.paid_until !== null &&
    signal.warn_days > 0 &&
    signal.paid_until - now <= signal.warn_days * 86400
  ) {
    return {
      ...base,
      state: "active",
      code: "expiring_soon",
      allowed: true,
      title: "Your plan ends soon",
      message: `Your YUMI AI plan ends on ${formatDate(signal.paid_until)}. Renew to keep using YUMI AI.`,
    };
  }
  return {
    ...base,
    state: "active",
    code: "ok",
    allowed: true,
    title: "YUMI AI is active",
    message: "Your licence is active.",
  };
}
