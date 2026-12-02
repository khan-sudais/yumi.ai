import { yumiShellName } from "../yumi/brand-text.js";

export function isTerminalInteractive(output: { isTTY?: boolean } = process.stdout): boolean {
  return process.stdin.isTTY ? output.isTTY === true : false;
}

// YUMI AI wording: these refusals reach customers' scripts and YUMI's own AI (a chat must not stop the YUMI it runs in).
export const NON_INTERACTIVE_GATEWAY_STOP_MESSAGE = `This would stop YUMI AI's background service (the AI and the dashboard stop with it). Type “yumi gateway stop” yourself in ${yumiShellName()}, or add --force in a script.`;

export const NON_INTERACTIVE_GATEWAY_RUN_FORCE_MESSAGE = `Refusing to stop YUMI AI's background service from a script or a chat. Type “yumi gateway stop” yourself in ${yumiShellName()} first.`;
