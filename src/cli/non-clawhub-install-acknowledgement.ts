import { theme } from "../../packages/terminal-core/src/theme.js";
import {
  formatNonClawHubInstallWarning,
  NON_CLAWHUB_INSTALL_FORCE_FLAG,
  type NonClawHubInstallSourceClass,
} from "../plugins/install-provenance.js";
import type { RuntimeEnv } from "../runtime.js";
import { promptYesNo } from "./prompt.js";

export {
  NON_CLAWHUB_INSTALL_FORCE_FLAG,
  type NonClawHubInstallSourceClass,
} from "../plugins/install-provenance.js";

export async function confirmNonClawHubInstall(params: {
  acknowledged?: boolean;
  runtime: RuntimeEnv;
  sourceClass: NonClawHubInstallSourceClass;
  spec: string;
}): Promise<boolean> {
  const warning = formatNonClawHubInstallWarning({
    sourceClass: params.sourceClass,
    spec: params.spec,
  });
  const interactive =
    process.stdin.isTTY && process.stdout.isTTY && process.env.YUMI_AGENT_EXEC !== "1";
  if (params.acknowledged || interactive) {
    params.runtime.log(theme.warn(warning));
    return params.acknowledged || (await promptYesNo("Install this non-ClawHub plugin source?"));
  }
  params.runtime.error(
    `${warning}\nInstall cancelled; rerun with ${NON_CLAWHUB_INSTALL_FORCE_FLAG} after reviewing the source.`,
  );
  return false;
}
