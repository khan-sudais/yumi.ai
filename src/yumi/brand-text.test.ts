import { describe, expect, it } from "vitest";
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
});
