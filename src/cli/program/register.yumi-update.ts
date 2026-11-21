// YUMI AI: `yumi update` (replaces the upstream update command in YUMI builds; see src/yumi/update/updater.ts).
import { connect } from "node:net";
import type { Command } from "commander";
import { resolveGatewayPort } from "../../config/paths.js";
import { resolveGatewayService } from "../../daemon/service.js";
import { defaultRuntime } from "../../runtime.js";
import { getLicenceManager } from "../../yumi/licence/gates.js";
import { planYumiUpdate, runYumiUpdateInConsole } from "../../yumi/update/updater.js";
import { runCommandWithRuntime } from "../cli-utils.js";
import { promptYesNo } from "../prompt.js";

async function serviceRunning(): Promise<boolean> {
  try {
    const service = resolveGatewayService();
    if (!(await service.isLoaded({ env: process.env }))) return false;
    return (await service.readRuntime(process.env)).status === "running";
  } catch {
    return false;
  }
}

function portInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: "127.0.0.1", port });
    const done = (v: boolean) => {
      socket.destroy();
      resolve(v);
    };
    socket.setTimeout(1500, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

export function registerYumiUpdateCommand(program: Command): void {
  program
    .command("update")
    .description("Update YUMI AI to the newest version")
    .option("--check", "only show whether a newer version is available")
    .option("--to <version>", "install this exact version (for example 1.1.0)")
    .option("--yes", "update without asking")
    .action(async (opts: { check?: boolean; to?: string; yes?: boolean }) => {
      await runCommandWithRuntime(defaultRuntime, async () => {
        const log = defaultRuntime.log;
        if (process.env.YUMI_AGENT_EXEC === "1") {
          defaultRuntime.error(
            "YUMI AI cannot update itself from a chat. Ask the user to click “Update now” in the dashboard, or to run “yumi update” in Command Prompt.",
          );
          process.exitCode = 1;
          return;
        }
        const view = await getLicenceManager()
          .checkNow()
          .catch(() => getLicenceManager().status());
        const service = await serviceRunning();
        const result = await planYumiUpdate({
          mode: "console",
          version: opts.to,
          offer: view.update,
          service,
        });
        if (!result.ok) {
          (result.upToDate ? log : defaultRuntime.error)(result.message);
          if (!result.upToDate) process.exitCode = 1;
          return;
        }
        const { plan } = result;
        log(
          `YUMI AI ${plan.previous} → ${plan.target}${view.update?.required ? "  (required)" : ""}`,
        );
        if (view.update?.latest === plan.target && view.update.notes_en)
          log(`  What’s new: ${view.update.notes_en}`);
        log(`  Download from: ${plan.registries[0]}`);
        if (opts.check) return;
        if (!service) {
          let cfg;
          try {
            cfg = (await import("../../config/io.runtime.js")).loadConfig({
              skipPluginValidation: true,
            });
          } catch {}
          if (await portInUse(resolveGatewayPort(cfg))) {
            defaultRuntime.error(
              "YUMI AI is running in another window (yumi gateway run). Close that window first, then run “yumi update” again.",
            );
            process.exitCode = 1;
            return;
          }
        }
        if (!opts.yes && process.stdin.isTTY) {
          const go = await promptYesNo(
            `Update now?${service ? " YUMI AI stops for a few minutes and then starts again." : ""}`,
            true,
          );
          if (!go) return;
        }
        const code = runYumiUpdateInConsole(plan);
        if (code === 0) {
          log(`✔ YUMI AI ${plan.target} is installed.`);
        } else if (code === 3) {
          defaultRuntime.error(
            `✖ The update did not work. YUMI AI ${plan.previous} is still installed. Details: ${plan.log}`,
          );
          process.exitCode = 1;
        } else {
          defaultRuntime.error(`✖ The update did not finish. Details: ${plan.log}`);
          process.exitCode = 1;
        }
      });
    });
}
