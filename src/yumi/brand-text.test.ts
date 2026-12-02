import { afterEach, describe, expect, it } from "vitest";
import { visibleWidth } from "../../packages/terminal-core/src/ansi.js";
import { setNoteTextTransform } from "../../packages/terminal-core/src/note-transform.js";
import { noteToStream } from "../../packages/terminal-core/src/note.js";
import { en } from "../wizard/i18n/locales/en.js";
import { zh_CN } from "../wizard/i18n/locales/zh-CN.js";
import { yumiBrandText, yumiShellName } from "./brand-text.js";

describe("yumiShellName", () => {
  it("names the place where customers type commands on each system", () => {
    expect(yumiShellName("darwin")).toBe("Terminal");
    expect(yumiShellName("win32")).toBe("Command Prompt");
    expect(yumiShellName("linux")).toBe("a terminal");
  });
});

describe("yumiBrandText", () => {
  it("shows YUMI AI and yumi commands, keeps the open-source attribution", () => {
    expect(yumiBrandText("Run `openclaw gateway status` to check OpenClaw.")).toBe(
      "Run `yumi gateway status` to check YUMI AI.",
    );
    expect(yumiBrandText("Built on open-source OpenClaw.")).toBe("Built on open-source OpenClaw.");
  });

  it("removes upstream links together with the label or dash that introduces them", () => {
    expect(
      yumiBrandText(
        "OpenClaw runs an AI agent with real access to this machine. Security guide: https://docs.openclaw.ai/gateway/security",
      ),
    ).toBe("YUMI AI runs an AI agent with real access to this machine.");
    expect(
      yumiBrandText(
        "Heads up: your agent gets real access to this machine — https://docs.openclaw.ai/security",
      ),
    ).toBe("Heads up: your agent gets real access to this machine");
    expect(
      yumiBrandText(
        "Use a non-loopback proxy address.\nDocs: https://docs.openclaw.ai/gateway/trusted-proxy-auth",
      ),
    ).toBe("Use a non-loopback proxy address.");
    expect(
      yumiBrandText(
        "Docs:\nhttps://docs.openclaw.ai/gateway/tailscale\nhttps://docs.openclaw.ai/web",
      ),
    ).toBe("");
    expect(
      yumiBrandText(
        "YUMI AI 运行的 AI 智能体拥有这台机器的实际访问权限。安全指南：https://docs.openclaw.ai/gateway/security",
      ),
    ).toBe("YUMI AI 运行的 AI 智能体拥有这台机器的实际访问权限。");
    // Text without an upstream link is untouched, including its own labels.
    expect(yumiBrandText("Docs: see the YUMI AI help page.\nRun openclaw doctor")).toBe(
      "Docs: see the YUMI AI help page.\nRun yumi doctor",
    );
  });

  it("guard: setup texts show no upstream name, link or orphaned link label after YUMI wording", () => {
    // A label the code joins with a link at run time; the joined text is covered by the link rule above.
    const fragments = new Set(["common.docs"]);
    const problems: string[] = [];
    const walk = (locale: string, node: unknown, path: string) => {
      if (typeof node === "string") {
        if (fragments.has(path)) {
          return;
        }
        const shown = yumiBrandText(node);
        if (
          /OpenClaw|openclaw\.ai|github\.com\/openclaw/.test(
            shown.replace(/open-source OpenClaw/g, ""),
          ) ||
          /(?:Security guide|Docs|文档|安全指南)\s*[:：]\s*$/m.test(shown) ||
          /\s[—–-]\s*$/m.test(shown)
        ) {
          problems.push(`${locale} ${path}: ${shown}`);
        }
        return;
      }
      if (node && typeof node === "object") {
        for (const [key, value] of Object.entries(node)) {
          walk(locale, value, path ? `${path}.${key}` : key);
        }
      }
    };
    walk("en", en, "");
    walk("zh-CN", zh_CN, "");
    expect(problems).toEqual([]);
  });
});

describe("YUMI wording in boxed notes", () => {
  afterEach(() => {
    setNoteTextTransform(undefined);
  });

  it("is applied before the box is laid out, so every border line has the same width", () => {
    setNoteTextTransform(yumiBrandText);
    let written = "";
    const output = {
      columns: 100,
      isTTY: false,
      write: (chunk: string | Uint8Array) => {
        written += typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
        return true;
      },
    } as unknown as NodeJS.WriteStream;

    noteToStream(
      "Workspace: ~/.yumi/workspace\nGateway: service installation skipped. Run `openclaw gateway run` to start it in the foreground.\nOpenClaw runs an AI agent with real access to this machine. Security guide: https://docs.openclaw.ai/gateway/security",
      "Local setup",
      output,
    );

    expect(written).not.toMatch(/openclaw|OpenClaw|Security guide/);
    expect(written).toContain("yumi gateway run");
    const boxed = written
      .split("\n")
      // Lines inside the box: a border at both ends (the lone "|" above the box is not one).
      .filter((line) => /^[│|].+[│|]\s*$/.test(line.replace(/\u001b\[[0-9;]*m/g, "")));
    expect(boxed.length).toBeGreaterThan(2);
    expect(new Set(boxed.map((line) => visibleWidth(line))).size).toBe(1);
  });

  it("drops a note whose whole text was upstream links", () => {
    setNoteTextTransform(yumiBrandText);
    let written = "";
    const output = {
      columns: 100,
      write: (chunk: string) => {
        written += chunk;
        return true;
      },
    } as unknown as NodeJS.WriteStream;
    noteToStream("Docs:\nhttps://docs.openclaw.ai/gateway/tailscale", "Tailscale", output);
    expect(written).toBe("");
  });
});
