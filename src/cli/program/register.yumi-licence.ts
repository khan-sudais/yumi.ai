// YUMI AI licence commands: `yumi activate <key>`, `yumi licence status|check|deactivate`.
import type { Command } from "commander";
import { defaultRuntime } from "../../runtime.js";
import { getLicenceManager, yumiLicencePayload } from "../../yumi/licence/gates.js";
import type { LicenceView } from "../../yumi/licence/index.js";
import { runCommandWithRuntime } from "../cli-utils.js";

const when = (unixS: number | null) =>
  unixS ? new Date(unixS * 1000).toLocaleString() : "no end date";

function printView(v: LicenceView): void {
  const log = defaultRuntime.log;
  log(`${v.allowed ? "✔" : "✖"} ${v.title}`);
  if (v.message && v.code !== "ok") log(`  ${v.message}`);
  if (v.plan) log(`  Plan: ${v.plan}  ·  Computers allowed: ${v.devices_allowed ?? "?"}`);
  if (v.paid_until !== null || v.plan) log(`  Paid until: ${when(v.paid_until)}`);
  if (v.last_ok) log(`  Last licence check: ${when(v.last_ok)}`);
  const off = Object.entries(v.features)
    .filter(([, on]) => !on)
    .map(([k]) => k);
  if (v.allowed && off.length > 0) log(`  Not in your plan: ${off.join(", ")}`);
  if (v.support) log(`  Support: ${v.support}`);
  if (v.code === "not_activated")
    log("  Activate with: yumi activate YUMI-XXXXX-XXXXX-XXXXX-XXXXX");
  if (v.update?.available) {
    log(
      `  ${v.update.required ? "Update required" : "Update available"}: YUMI AI ${v.update.latest} (this computer: ${v.update.current})`,
    );
    log("  Update with: yumi update");
  }
}

export function registerYumiLicenceCommands(program: Command): void {
  program
    .command("activate")
    .description("Activate YUMI AI on this computer with your licence key")
    .argument("<key>", "licence key, e.g. YUMI-XXXXX-XXXXX-XXXXX-XXXXX")
    .option("--json", "Output JSON", false)
    .action(async (key: string, opts: { json?: boolean }) => {
      await runCommandWithRuntime(defaultRuntime, async () => {
        const result = await getLicenceManager().activate(String(key ?? ""));
        if (opts.json) {
          defaultRuntime.log(
            JSON.stringify(
              {
                ok: result.ok,
                error: result.error ?? null,
                message: result.message ?? null,
                licence: yumiLicencePayload(result.view),
              },
              null,
              2,
            ),
          );
        } else if (result.ok) {
          printView(result.view);
          defaultRuntime.log(
            "  YUMI AI is ready. If the gateway is running it picks this up within a minute.",
          );
        } else {
          defaultRuntime.error(
            `✖ Activation failed: ${result.message ?? result.error ?? "unknown error"}`,
          );
        }
        if (!result.ok) process.exitCode = 1;
      });
    });

  const showStatus = async (json: boolean) => {
    await runCommandWithRuntime(defaultRuntime, async () => {
      const v = getLicenceManager().status();
      if (json) defaultRuntime.log(JSON.stringify(yumiLicencePayload(v), null, 2));
      else printView(v);
    });
  };

  const licence = program
    .command("licence")
    .description("Show or check this computer's YUMI AI licence")
    .option("--json", "Output JSON", false)
    .action(async (opts: { json?: boolean }) => showStatus(opts.json === true));

  licence
    .command("status")
    .description("Show the licence saved on this computer (no internet needed)")
    .option("--json", "Output JSON", false)
    .action(async (opts: { json?: boolean }) => showStatus(opts.json === true));

  licence
    .command("check")
    .description("Ask the licence server now (after a renewal or unblock)")
    .option("--json", "Output JSON", false)
    .action(async (opts: { json?: boolean }) => {
      await runCommandWithRuntime(defaultRuntime, async () => {
        const v = await getLicenceManager().checkNow();
        if (opts.json) defaultRuntime.log(JSON.stringify(yumiLicencePayload(v), null, 2));
        else printView(v);
      });
    });

  licence
    .command("deactivate")
    .description("Remove the licence from this computer and free its seat")
    .option("--yes", "Confirm", false)
    .option("--json", "Output JSON", false)
    .action(async (opts: { yes?: boolean; json?: boolean }) => {
      await runCommandWithRuntime(defaultRuntime, async () => {
        if (!opts.yes) {
          defaultRuntime.error(
            "This stops YUMI AI on this computer. Run again with --yes to confirm.",
          );
          process.exitCode = 1;
          return;
        }
        const r = await getLicenceManager().deactivate();
        if (opts.json) defaultRuntime.log(JSON.stringify(r, null, 2));
        else if (r.ok) defaultRuntime.log(`✔ ${r.message}`);
        else defaultRuntime.error(`! ${r.message}`);
      });
    });
}
