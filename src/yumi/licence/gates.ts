// YUMI AI licence gates. The engine calls these from a few one-line hooks:
//   gateway start · agent runs (chat / channels / automations) · inbound channel messages ·
//   every model request · skill/plugin installs · every AI tool call.
// Every gate fails CLOSED: if the licence cannot be read, YUMI is treated as locked.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { getLicenceManager, licenceView, resolveYumiStateDir, startLicence } from "./index.js";
import type { LicenceFeature, LicenceView } from "./index.js";

const FEATURE_NAMES: Record<LicenceFeature, string> = {
  chat: "AI chat",
  channels: "messaging channels (WhatsApp, Telegram, …)",
  automations: "scheduled automations",
  skills: "installing skills and plugins",
};
const CHECK_FAILED = "YUMI AI could not check its licence. Run: yumi licence status";
const AUTOMATION_TRIGGERS = new Set(["cron", "heartbeat", "campaign", "budget"]);

function safeView(): LicenceView | null {
  try {
    return licenceView();
  } catch {
    return null;
  }
}

function lockedText(v: LicenceView): string {
  return `${v.title}. ${v.message}${v.support ? ` Support: ${v.support}` : ""}`;
}

/** Message when YUMI may not work at all right now (locked / not activated / check failed). */
export function yumiLicenceLockedMessage(): string | undefined {
  const v = safeView();
  if (!v) return CHECK_FAILED;
  return v.allowed ? undefined : lockedText(v);
}

/** Message when a feature is not allowed (locked, or switched off for this plan). */
export function yumiLicenceFeatureMessage(feature: LicenceFeature): string | undefined {
  const v = safeView();
  if (!v) return CHECK_FAILED;
  if (!v.allowed) return lockedText(v);
  if (v.features[feature] === false) return `Your YUMI AI plan does not include ${FEATURE_NAMES[feature]}.`;
  return undefined;
}

function isDashboardChannel(channel: string | undefined): boolean {
  return !channel || channel === "webchat";
}

/** Agent-run gate, same shape as a before_agent_run hook block. */
export function yumiLicenceAgentRunBlock(ctx?: {
  trigger?: string;
  channel?: string;
  messageProvider?: string;
}): { blockedBy: string; message: string } | undefined {
  const channel = ctx?.channel ?? ctx?.messageProvider;
  const feature: LicenceFeature = AUTOMATION_TRIGGERS.has(ctx?.trigger ?? "")
    ? "automations"
    : isDashboardChannel(channel)
      ? "chat"
      : "channels";
  const message = yumiLicenceFeatureMessage(feature);
  return message ? { blockedBy: "yumi-licence", message } : undefined;
}

/** Inbound gate: true = drop a channel message silently (contacts never see licence details). */
export function yumiLicenceShouldSilenceInbound(channelId: string | undefined): boolean {
  if (isDashboardChannel(channelId)) return false; // dashboard chat gets a visible message from the run gate
  return yumiLicenceFeatureMessage("channels") !== undefined;
}

/** Every model request (backstop for all AI use). */
export function yumiLicenceAssertModelCall(): void {
  const message = yumiLicenceLockedMessage();
  if (message) throw new Error(message);
}

/** Skill and plugin installs. */
export function yumiLicenceInstallBlockReason(): string | undefined {
  return yumiLicenceFeatureMessage("skills");
}

// ---------------------------------------------------------------- AI tool guard

let installRootCache: string | null | undefined;

/** YUMI's own program folder (…/node_modules/yumi-ai), found from this compiled file. */
export function yumiInstallRoot(): string | null {
  if (installRootCache !== undefined) return installRootCache;
  installRootCache = null;
  try {
    let dir = dirname(fileURLToPath(import.meta.url));
    for (let i = 0; i < 8; i++) {
      const pkg = join(dir, "package.json");
      if (existsSync(pkg)) {
        const name = JSON.parse(readFileSync(pkg, "utf8"))?.name;
        if (name === "yumi-ai" || name === "openclaw") {
          installRootCache = dir;
          break;
        }
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  } catch {
    installRootCache = null;
  }
  return installRootCache;
}

const READ_ONLY_TOOLS = new Set(["read", "ls", "list", "glob", "grep", "find", "view"]);
const norm = (s: string) => s.toLowerCase().replaceAll("\\\\", "/").replaceAll("\\", "/");

/**
 * Blocks AI tool calls that would touch the licence files (any tool) or change YUMI's own program
 * files (any tool except read-only ones), and every tool while YUMI is locked.
 * Enforced in code — no prompt or approval can override it.
 */
export function yumiToolCallBlockReason(toolName: string, params: unknown): string | undefined {
  const locked = yumiLicenceLockedMessage();
  if (locked) return locked;
  let text: string;
  try {
    text = norm(typeof params === "string" ? params : JSON.stringify(params ?? ""));
  } catch {
    return undefined;
  }
  const licenceDirs = ["/.yumi/licence"];
  try {
    licenceDirs.push(norm(resolve(resolveYumiStateDir(), "licence")));
  } catch {}
  if (licenceDirs.some((d) => text.includes(d)) || /\.yumi\/licence|licence\/(device\.key|state\.json)/.test(text)) {
    return "Blocked: YUMI AI's licence files are protected. The licence can only be changed by your YUMI AI seller.";
  }
  if (!READ_ONLY_TOOLS.has(toolName.toLowerCase())) {
    const root = yumiInstallRoot();
    const programDirs = ["node_modules/yumi-ai"];
    if (root) programDirs.push(norm(root));
    if (programDirs.some((d) => text.includes(d))) {
      return "Blocked: YUMI AI's program files are protected and cannot be changed by the AI.";
    }
  }
  return undefined;
}

// ---------------------------------------------------------------- gateway

export function startYumiLicence(log?: { info: (msg: string) => void; warn: (msg: string) => void }): void {
  try {
    const manager = startLicence();
    const first = manager.current();
    const line = (v: LicenceView) => `YUMI AI licence: ${v.title}${v.allowed ? "" : ` — ${v.message}`}`;
    if (first.allowed) log?.info(line(first));
    else log?.warn(line(first));
    manager.onChange((v) => {
      if (v.allowed) log?.info(line(v));
      else log?.warn(line(v));
    });
  } catch (error) {
    log?.warn(`YUMI AI licence could not start: ${String(error)}`);
  }
}

/** Plain JSON for the dashboard and CLI. */
export function yumiLicencePayload(v: LicenceView) {
  return {
    state: v.state,
    code: v.code,
    allowed: v.allowed,
    title: v.title,
    message: v.message,
    support: v.support,
    reasonCode: v.reason_code,
    plan: v.plan,
    devicesAllowed: v.devices_allowed,
    paidUntil: v.paid_until,
    offlineUntil: v.offline_until,
    lastCheck: v.last_ok,
    features: v.features,
  };
}

export { getLicenceManager };
