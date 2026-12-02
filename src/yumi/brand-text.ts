// YUMI AI branding for everything the engine shows or sends.
// - yumiBrandText: product name + `openclaw <command>` -> YUMI AI / `yumi <command>` (screen text).
// - yumiBrandModelRequest: same for the text YUMI sends to AI models (system prompts, tool descriptions),
//   so the model introduces itself as YUMI AI. Tool names, ids, config keys and paths are never touched.
// - installYumiTerminalBrand: applies yumiBrandText to what YUMI prints in an interactive terminal only
//   (piped output, --json for scripts and log files stay exactly as they are).
// The honest attribution "open-source OpenClaw" is kept on purpose.

import { setNoteTextTransform } from "../../packages/terminal-core/src/note-transform.js";

// Word start also right after a terminal colour code (ESC[..m), which ends with a letter.
const NAME_RE =
  /(?<!open-source )(?:(?<=\u001b\[[0-9;]*m)|(?<![A-Za-z0-9_]))OpenClaw(?![A-Za-z0-9_])/g;
const CMD_RE =
  /(?:(?<=\u001b\[[0-9;]*m)|(?<![A-Za-z0-9_]))openclaw(?= +(?:--?[a-z]|[a-z][a-z0-9-]*\b))/g;
// Upstream documentation and source links (docs.openclaw.ai, openclaw.ai, github.com/openclaw/openclaw).
const LINK_SRC = String.raw`https?:\/\/(?:(?:docs\.)?openclaw\.ai\/?|github\.com\/openclaw\/openclaw)[^\s)"'\`<>\\]*`;
const LINK_TEST_RE = new RegExp(LINK_SRC);
// The words or dash that only introduce such a link go with it: "Security guide: <link>", "Docs: <link>",
// "文档：<link>", "... — <link>".
const LINK_LABEL_SRC = String.raw`(?:\b(?:Docs|Documentation|Security guide|Guide|More info|Learn more|Read more|See)|文档|安全指南|指南)`;
const LEAD_LINK_RE = new RegExp(
  String.raw`(?:[ \t]*${LINK_LABEL_SRC}[ \t]*[:：]|[ \t]+[—–-])?[ \t]*${LINK_SRC}`,
  "g",
);
// A label left alone on its line ("Docs:" above a list of links) once the links are gone.
const LABEL_ONLY_RE = new RegExp(String.raw`^[ \t]*${LINK_LABEL_SRC}[ \t]*[:：][ \t]*\r?$`);

/** Remove upstream links with their introducing label; lines that held only links disappear. */
function stripUpstreamLinks(text: string): string {
  if (!LINK_TEST_RE.test(text)) {
    return text;
  }
  const kept: string[] = [];
  for (const line of text.split("\n")) {
    const stripped = line.replace(LEAD_LINK_RE, "");
    if (stripped !== line && stripped.trim() === "") {
      continue;
    }
    kept.push(stripped);
  }
  return kept.filter((line) => !LABEL_ONLY_RE.test(line)).join("\n");
}

/** Where customers type YUMI commands: "Terminal" on a Mac, "Command Prompt" on Windows. */
export function yumiShellName(platform: NodeJS.Platform = process.platform): string {
  if (platform === "darwin") {
    return "Terminal";
  }
  return platform === "win32" ? "Command Prompt" : "a terminal";
}

function hasBrand(text: string): boolean {
  return text.indexOf("OpenClaw") !== -1 || text.indexOf("openclaw") !== -1;
}

export function yumiBrandText(text: string): string {
  if (typeof text !== "string" || text.length < 6 || !hasBrand(text)) {
    return text;
  }
  return stripUpstreamLinks(text)
    .replace(/`openclaw`/g, "`yumi`")
    .replace(CMD_RE, "yumi")
    .replace(NAME_RE, "YUMI AI");
}

/** Text sent to a model: keep the `openclaw` tool name (it is a real tool id), rebrand the rest. */
export function yumiBrandPrompt(text: string): string {
  if (typeof text !== "string" || !hasBrand(text)) {
    return text;
  }
  return stripUpstreamLinks(text).replace(CMD_RE, "yumi").replace(NAME_RE, "YUMI AI");
}

/** Rebrand a model HTTP request body (JSON text) before it leaves this computer. */
export function yumiBrandModelRequest<T extends { body?: unknown } | undefined>(init: T): T {
  if (!init || typeof init.body !== "string" || !hasBrand(init.body)) {
    return init;
  }
  const body = yumiBrandPrompt(init.body);
  return body === init.body ? init : ({ ...init, body } as T);
}

let terminalBrandInstalled = false;

/** Interactive terminals only: show YUMI AI instead of the upstream name, and title the window. */
export function installYumiTerminalBrand(): void {
  if (terminalBrandInstalled) {
    return;
  }
  terminalBrandInstalled = true;
  if (process.stdout?.isTTY) {
    // Boxed notes are reworded before their width and border are laid out; the stream filter below would shorten
    // lines inside an already drawn box and leave labels such as "Security guide:" without their link.
    setNoteTextTransform(yumiBrandText);
  }
  for (const stream of [process.stdout, process.stderr]) {
    if (!stream || !stream.isTTY) {
      continue;
    }
    const original = stream.write.bind(stream) as (...args: unknown[]) => boolean;
    (stream as { write: (...args: unknown[]) => boolean }).write = (
      chunk: unknown,
      ...rest: unknown[]
    ) => {
      if (typeof chunk === "string") {
        return original(yumiBrandText(chunk), ...rest);
      }
      if (
        chunk instanceof Uint8Array &&
        (rest.length === 0 ||
          typeof rest[0] !== "string" ||
          rest[0] === "utf8" ||
          rest[0] === "utf-8")
      ) {
        const text = Buffer.from(chunk).toString("utf8");
        if (hasBrand(text)) {
          return original(yumiBrandText(text), ...rest);
        }
      }
      return original(chunk, ...rest);
    };
  }
  setYumiTerminalTitle("YUMI AI");
}

/** Window / tab title of the terminal (the process title stays as the engine needs it). */
export function setYumiTerminalTitle(title: string): void {
  if (process.stdout && process.stdout.isTTY) {
    process.stdout.write(`\u001b]0;${title}\u0007`);
  }
}
