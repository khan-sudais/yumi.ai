import { stdin, stdout } from "node:process";
import { promptYesNo } from "./prompt.js";

export function resolveClawHubInstallConfirmation(): (() => Promise<boolean>) | undefined {
  // YUMI AI: the AI runs installs the user asked for in chat; no keyboard question (same as non-terminal use).
  if (!stdin.isTTY || !stdout.isTTY || process.env.YUMI_AGENT_EXEC === "1") {
    return undefined;
  }
  return async () => await promptYesNo("Proceed with installation?");
}
