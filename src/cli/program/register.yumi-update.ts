// YUMI AI: `yumi update` (replaces the upstream update command in YUMI builds; see src/yumi/update/updater.ts).
import { connect } from "node:net";
import type { Command } from "commander";
import { resolveGatewayPort } from "../../config/paths.js";
import { resolveGatewayService } from "../../daemon/service.js";
import { defaultRuntime } from "../../runtime.js";
import { yumiShellName } from "../../yumi/brand-text.js";
import { getLicenceManager } from "../../yumi/licence/gates.js";
import {
  planYumiUpdate,
  readLastYumiUpdateResult,
  runYumiUpdateInConsole,
  startYumiUpdateInBackground,
} from "../../yumi/update/updater.js";
import { runCommandWithRuntime } from "../cli-utils.js";
import { promptYesNo } from "../prompt.js";

/** The background service, if it is running: its process id lets the helper wait until it has really stopped. */
async function runningService(): Promise<{ pid: number | null } | null> {
  try {
    const service = resolveGatewayService();
    if (!(await service.isLoaded({ env: process.env }))) return null;
    const runtime = await service.readRuntime(process.env);
    return runtime.status === "running" ? { pid: runtime.pid ?? null } : null;
  } catch {
    return null;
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
    .option("--status", "show how the last update went")
    .action(async (opts: { check?: boolean; to?: string; yes?: boolean; status?: boolean }) => {
      await runCommandWithRuntime(defaultRuntime, async () => {
        const log = defaultRuntime.log;
        if (opts.status) {
          const last = readLastYumiUpdateResult();
          if (!last) log("No YUMI AI update has run on this computer yet.");
          else {
            const word =
              {
                ok: "finished",
                "rolled-back": "did not work, the previous version was put back",
                failed: "failed",
              }[last.result] ?? last.result;
            log(
              `Last update (${new Date(last.at).toLocaleString()}): ${word}${last.detail ? ` — ${last.detail}` : ""}`,
            );
          }
          return;
        }
        if (process.env.YUMI_AGENT_EXEC === "1") {
          defaultRuntime.error(
            `YUMI AI cannot update itself from a chat. Ask the user to click “Update now” in the dashboard, or to run “yumi update” in ${yumiShellName()}.`,
          );
          process.exitCode = 1;
          return;
        }
        const view = await getLicenceManager()
          .checkNow()
          .catch(() => getLicenceManager().status());
        const running = await runningService();
        const service = running !== null;
        let cfg;
        try {
          cfg = (await import("../../config/io.runtime.js")).loadConfig({
            skipPluginValidation: true,
          });
        } catch {}
        const port = resolveGatewayPort(cfg);
        // Windows keeps YUMI's native files locked while this command runs, so there the update runs in the
        // background after this command has exited (see startYumiUpdateInBackground).
        const windows = process.platform === "win32";
        const result = await planYumiUpdate({
          mode: windows ? "background" : "console",
          version: opts.to,
          offer: view.update,
          service,
          waitPids: [...(running?.pid ? [running.pid] : []), ...(windows ? [process.pid] : [])],
          port,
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
          if (await portInUse(port)) {
            defaultRuntime.error(
              "YUMI AI is running in another window (yumi gateway run). Close that window first, then run “yumi update” again.",
            );
            process.exitCode = 1;
            return;
          }
        }
        if (!opts.yes && process.stdin.isTTY) {
          const go = await promptYesNo(
            `Update now?${service ? " YUMI AI stops and starts again; this can take up to about 10 minutes." : ""}`,
            true,
          );
          if (!go) return;
        }
        if (windows) {
          startYumiUpdateInBackground(plan);
          log(
            `YUMI AI is updating to ${plan.target} in the background (up to about 10 minutes${service ? "; YUMI stops and starts again" : ""}).`,
          );
          log("You can close this window. To see how it went: yumi update --status");
          return;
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
