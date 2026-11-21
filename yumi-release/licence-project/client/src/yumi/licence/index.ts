// YUMI AI licence module — public surface used by the engine hooks.
//   Hooks call assertLicenceAllowed("chat" | "channels" | "automations" | "skills") before doing work.
//   The gateway calls startLicence() once at startup.
import { resolveStateDir } from "../../config/state-dir.js";
import { LICENCE_SERVER_URL, LICENCE_TRUSTED_KEYS } from "./config.js";
import type { LicenceView } from "./decide.js";
import { yumiAppVersion } from "./install.js";
import { LicenceManager } from "./manager.js";

export type { LicenceView } from "./decide.js";
export { LicenceManager } from "./manager.js";

import type { LicenceFeature } from "./signal.js";
export type { LicenceFeature } from "./signal.js";

const FEATURE_NAMES: Record<LicenceFeature, string> = {
  chat: "AI chat",
  channels: "messaging channels (WhatsApp, Telegram, …)",
  automations: "scheduled automations",
  skills: "installing skills and plugins",
};

export class LicenceLockedError extends Error {
  readonly code = "YUMI_LICENCE_LOCKED";
  readonly view: LicenceView;
  readonly feature: LicenceFeature;
  constructor(view: LicenceView, feature: LicenceFeature) {
    super(
      view.allowed
        ? `Your YUMI AI plan does not include ${FEATURE_NAMES[feature]}.`
        : `${view.title}. ${view.message}`,
    );
    this.name = "LicenceLockedError";
    this.view = view;
    this.feature = feature;
  }
}

let active: LicenceManager | null = null;

/** The licence lives in the same state folder the engine uses (YUMI: ~/.yumi). */
export function resolveYumiStateDir(env: NodeJS.ProcessEnv = process.env): string {
  return resolveStateDir(env);
}

/** The one manager for this process (built-in server + keys; nothing configurable). */
export function getLicenceManager(appVersion = yumiAppVersion()): LicenceManager {
  if (!active) {
    active = new LicenceManager({
      stateDir: resolveYumiStateDir(),
      serverUrl: LICENCE_SERVER_URL,
      trustedKeys: LICENCE_TRUSTED_KEYS,
      appVersion,
    });
  }
  return active;
}

/** Test seam only. */
export function setLicenceManagerForTests(manager: LicenceManager | null): void {
  active = manager;
}

export function startLicence(appVersion?: string): LicenceManager {
  const m = getLicenceManager(appVersion);
  m.start();
  return m;
}

export function licenceView(): LicenceView {
  return getLicenceManager().current();
}

/** Fail-closed gate: throws LicenceLockedError when YUMI may not work right now. */
export function assertLicenceAllowed(feature: LicenceFeature): void {
  const view = licenceView();
  if (!view.allowed || view.features[feature] === false)
    throw new LicenceLockedError(view, feature);
}
