// YUMI AI display branding for the Control UI.
// One place turns the upstream product name into "YUMI AI" and `openclaw <command>` into `yumi <command>`
// for everything the customer sees: translated texts (en + zh-CN), settings hints, hard-coded labels and
// messages that come from the Gateway. Internal ids, config keys and file paths are never touched
// (only the capitalised name and command-shaped text are rewritten).

const NAME_RE = /\bOpenClaw\b/g;
const TICK_RE = /`openclaw`/g;
const CMD_RE = /\bopenclaw(?= +(?:--?[a-z]|[a-z][a-z0-9-]*\b))/g;
const URL_RE = /https?:\/\/(?:docs\.)?openclaw\.ai\/?[^\s)"'`<>]*/g;

// Internal client names shown on the Devices page, and the engine build line.
const CLIENT_ID_RE = /\bopenclaw-(?:control-ui|tui|cli)\b/g;
export const CLIENT_LABELS: Record<string, string> = {
  "openclaw-control-ui": "YUMI AI dashboard",
  "openclaw-tui": "YUMI AI terminal",
  "openclaw-cli": "YUMI AI command line",
};
export const BUILD_LINE_RE = /^(\s*)(\d{4}\.\d{1,2}\.\d{1,3})\s*·\s*[\w./-]*@[0-9a-f]{6,40}\*?(\s*)$/;

export function yumiBrandText(text: string): string;
export function yumiBrandText(text: string | null | undefined): string | null | undefined;
export function yumiBrandText(text: string | null | undefined): string | null | undefined {
  if (typeof text !== "string" || text.length < 6) {
    return text;
  }
  if (text.indexOf("OpenClaw") === -1 && text.indexOf("openclaw") === -1) {
    return text;
  }
  return text
    .replace(CLIENT_ID_RE, (id) => CLIENT_LABELS[id] ?? id)
    .replace(URL_RE, "")
    .replace(TICK_RE, "`yumi`")
    .replace(CMD_RE, "yumi")
    .replace(NAME_RE, "YUMI AI");
}
