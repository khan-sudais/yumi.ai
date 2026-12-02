// YUMI AI updater (yumi update + the dashboard's "Update now"). One owner for updating the yumi-ai npm package;
// the upstream updater stays off in YUMI because it can only update the "openclaw" package layout.
//
// Trust: the version and its npm file fingerprint come from the signed licence signal (Settings → YUMI AI updates).
// Each registry must report exactly that fingerprint for the version, and npm checks the downloaded file against
// it, so a fast mirror can be used without trusting it. Without an offer (not activated, older server) the
// fingerprint from npmjs.org is used, which is what a plain "npm install -g" trusts too.
import { spawn, spawnSync } from "node:child_process";
import {
  accessSync,
  constants as fsConstants,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import {
  disableUpdatedPackageCompileCacheEnv,
  stripGatewayServiceMarkerEnv,
} from "../../cli/update-cli/update-command-service-env.js";
import { resolveGatewayWindowsTaskName } from "../../daemon/constants.js";
import { yumiShellName } from "../brand-text.js";
import type { UpdateView } from "../licence/decide.js";
import { resolveYumiStateDir } from "../licence/index.js";
import { yumiAppVersion, yumiInstallRoot } from "../licence/install.js";
import { compareVersions, isYumiVersion } from "../licence/update-offer.js";
import { preferredRegistryOrder, YUMI_REGISTRIES } from "../npm-registry.js";
import { YUMI_UPDATE_HELPER_SCRIPT } from "./helper-script.js";

/** Fastest answer wins; the China mirror is listed first so it wins ties. */
// One list for YUMI's downloads (updates and npm add-ons).
export { YUMI_REGISTRIES };
const NPMJS = "https://registry.npmjs.org";

/**
 * Download servers: YUMI_UPDATE_REGISTRIES (comma-separated, e.g. a company registry) or the defaults.
 * Safe to override: with a seller offer the file must still match the signed fingerprint.
 */
export function resolveYumiRegistries(env: NodeJS.ProcessEnv = process.env): string[] {
  const custom = (env.YUMI_UPDATE_REGISTRIES ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter((s) => /^https?:\/\/[^\s]+$/.test(s));
  return custom.length > 0 ? custom : [...YUMI_REGISTRIES];
}

export interface RegistryProbe {
  registry: string;
  ms: number;
  latest: string | null;
  integrities: Record<string, string>;
}

export async function probeRegistry(
  registry: string,
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 10_000,
): Promise<RegistryProbe | null> {
  const started = performance.now();
  try {
    const res = await fetchImpl(`${registry}/yumi-ai`, {
      headers: { accept: "application/vnd.npm.install-v1+json" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status !== 200) return null;
    const json = (await res.json()) as {
      "dist-tags"?: Record<string, unknown>;
      versions?: Record<string, { dist?: { integrity?: unknown } }>;
    };
    const integrities: Record<string, string> = {};
    for (const [v, m] of Object.entries(json.versions ?? {})) {
      if (typeof m?.dist?.integrity === "string") integrities[v] = m.dist.integrity;
    }
    const latest = json["dist-tags"]?.latest;
    return {
      registry,
      ms: performance.now() - started,
      latest: isYumiVersion(latest) ? latest : null,
      integrities,
    };
  } catch {
    return null;
  }
}

export interface YumiUpdatePlan {
  mode: "console" | "background";
  previous: string;
  target: string;
  integrity: string;
  /** Registries that serve the target with exactly this fingerprint, fastest first. */
  registries: string[];
  node: string;
  npmCli: string;
  entry: string;
  pkgRoot: string;
  prefix: string;
  log: string;
  service: boolean;
  /** Windows: the scheduled task the helper stops and starts with schtasks.exe (null elsewhere or without service). */
  windowsTaskName: string | null;
  /** YUMI's port; after the restart the helper waits until it answers. */
  port: number | null;
  /** How long the helper waits for that port after starting YUMI again (Windows can need about 4 minutes). */
  startWaitS: number;
  /** Windows: how long the helper waits for the task to report "running" after each start request. */
  taskCheckS: number;
  /** Processes the helper waits for before npm runs (the stopped service; on Windows also the yumi command). */
  waitPids: number[];
  installTimeoutS: number;
  env: NodeJS.ProcessEnv;
  /**
   * Windows: the helper is created through WMI and may not inherit this environment, so it gets this short,
   * secret-free list for the commands it runs (written into its private parameters file).
   */
  childEnv: Record<string, string> | null;
}

export type PlanResult =
  | { ok: true; plan: YumiUpdatePlan }
  | { ok: false; upToDate?: boolean; message: string };

/** Where this YUMI lives: …/node_modules/yumi-ai inside an "npm install -g" folder. */
export function resolveGlobalInstall(
  pkgRoot: string | null,
  platform = process.platform,
): { pkgRoot: string; prefix: string } | null {
  if (!pkgRoot || basename(dirname(pkgRoot)) !== "node_modules") return null;
  const modules = dirname(pkgRoot);
  if (platform === "win32") return { pkgRoot, prefix: dirname(modules) };
  return basename(dirname(modules)) === "lib"
    ? { pkgRoot, prefix: dirname(dirname(modules)) }
    : null;
}

/** npm that came with this Node (no shell needed: run npm-cli.js with node itself). */
export function resolveNpmCli(node = process.execPath, platform = process.platform): string | null {
  const candidates =
    platform === "win32"
      ? [join(dirname(node), "node_modules", "npm", "bin", "npm-cli.js")]
      : [
          join(dirname(dirname(node)), "lib", "node_modules", "npm", "bin", "npm-cli.js"),
          join(dirname(node), "node_modules", "npm", "bin", "npm-cli.js"),
        ];
  return candidates.find((c) => existsSync(c)) ?? null;
}

export interface PlanOptions {
  mode: "console" | "background";
  /** Explicit version (yumi update --version X); otherwise the seller's offer, otherwise npm's latest. */
  version?: string;
  offer: UpdateView | null;
  service: boolean;
  waitPids?: number[];
  port?: number | null;
  platform?: NodeJS.Platform;
  force?: boolean;
  fetchImpl?: typeof fetch;
  /** Test seams. */
  pkgRoot?: string | null;
  node?: string;
  npmCli?: string | null;
  previous?: string;
  stateDir?: string;
  canReplace?: (pkgRoot: string) => boolean;
}

/**
 * npm replaces YUMI's files during an update, so this user must be able to write them. A Mac install made with
 * "sudo npm install -g" (or a Windows install made as administrator) belongs to the administrator.
 */
function canReplaceInstall(pkgRoot: string): boolean {
  if (!existsSync(pkgRoot)) {
    return true;
  }
  try {
    accessSync(pkgRoot, fsConstants.W_OK);
    accessSync(dirname(pkgRoot), fsConstants.W_OK);
    return true;
  } catch {
    return false;
  }
}

export async function planYumiUpdate(o: PlanOptions): Promise<PlanResult> {
  const install = resolveGlobalInstall(o.pkgRoot !== undefined ? o.pkgRoot : yumiInstallRoot());
  if (!install) {
    return {
      ok: false,
      message:
        "This YUMI AI was not installed with “npm install -g yumi-ai”, so it cannot update itself. Update it the way it was installed.",
    };
  }
  const node = o.node ?? process.execPath;
  const npmCli = o.npmCli !== undefined ? o.npmCli : resolveNpmCli(node);
  if (!npmCli)
    return {
      ok: false,
      message: `npm was not found next to Node.js (${node}). Reinstall Node.js 24 LTS, then try again.`,
    };
  const previous = o.previous ?? yumiAppVersion();
  if (!isYumiVersion(previous))
    return { ok: false, message: "The installed YUMI AI version could not be read." };
  if (o.version !== undefined && !isYumiVersion(o.version))
    return { ok: false, message: "Write the version like 1.1.0." };

  const probes = (
    await Promise.all(resolveYumiRegistries().map((r) => probeRegistry(r, o.fetchImpl)))
  ).filter((p): p is RegistryProbe => p !== null);
  if (probes.length === 0)
    return {
      ok: false,
      message:
        "No download server could be reached (registry.npmmirror.com, registry.npmjs.org). Check the internet connection.",
    };
  const npmjs = probes.find((p) => p.registry === NPMJS) ?? null;
  const target = o.version ?? o.offer?.latest ?? npmjs?.latest ?? probes[0]!.latest;
  if (!target) return { ok: false, message: "The newest YUMI AI version could not be found." };
  if (!o.force && compareVersions(target, previous) === 0) {
    return { ok: false, upToDate: true, message: `YUMI AI ${previous} is already installed.` };
  }
  if (!o.force && !o.version && compareVersions(target, previous) < 0) {
    return {
      ok: false,
      upToDate: true,
      message: `YUMI AI ${previous} is newer than the offered ${target}; nothing to do.`,
    };
  }
  if (!(o.canReplace ?? canReplaceInstall)(install.pkgRoot)) {
    const platform = o.platform ?? process.platform;
    return {
      ok: false,
      message:
        platform === "win32"
          ? `YUMI AI was installed as administrator, so it cannot update itself. Open Command Prompt as administrator and run: npm install -g yumi-ai@${target}`
          : `YUMI AI was installed with administrator rights (sudo), so it cannot update itself. In ${yumiShellName(platform)} run: sudo npm install -g yumi-ai@${target}`,
    };
  }
  const integrity =
    o.offer?.latest === target ? o.offer.integrity : (npmjs ?? probes[0]!).integrities[target];
  if (!integrity)
    return { ok: false, message: `YUMI AI ${target} is not on the download servers.` };
  // China mirror first in mainland China, otherwise the fastest first (same rule as add-ons).
  const registries = preferredRegistryOrder(
    probes.filter((p) => p.integrities[target] === integrity),
  ).map((p) => p.registry);
  if (registries.length === 0) {
    return {
      ok: false,
      message: `The download servers do not have the exact YUMI AI ${target} file yet (the China mirror can take up to an hour after a release). Try again later.`,
    };
  }
  const stateDir = o.stateDir ?? resolveYumiStateDir();
  const env = disableUpdatedPackageCompileCacheEnv(
    withoutAgentMarker(stripGatewayServiceMarkerEnv(process.env)),
  );
  return {
    ok: true,
    plan: {
      mode: o.mode,
      previous,
      target,
      integrity,
      registries,
      node,
      npmCli,
      entry: join(install.pkgRoot, "yumi.mjs"),
      pkgRoot: install.pkgRoot,
      prefix: install.prefix,
      log: join(stateDir, "logs", "yumi-update.log"),
      service: o.service,
      windowsTaskName:
        o.service && (o.platform ?? process.platform) === "win32"
          ? process.env.OPENCLAW_WINDOWS_TASK_NAME?.trim() ||
            resolveGatewayWindowsTaskName(process.env.OPENCLAW_PROFILE)
          : null,
      port: o.port ?? null,
      startWaitS: 10 * 60,
      taskCheckS: 30,
      waitPids: (o.waitPids ?? []).filter((pid) => Number.isSafeInteger(pid) && pid > 0),
      installTimeoutS: 45 * 60,
      env,
      childEnv: ["win32", "darwin"].includes(o.platform ?? process.platform)
        ? safeChildEnv(env)
        : null,
    },
  };
}

// System and npm settings the helper's commands need on Windows; anything that looks like a credential stays out.
const CHILD_ENV_NAMES = new Set(
  [
    "PATH",
    "PATHEXT",
    "SYSTEMROOT",
    "WINDIR",
    "COMSPEC",
    "SYSTEMDRIVE",
    "TEMP",
    "TMP",
    "USERPROFILE",
    "HOMEDRIVE",
    "HOMEPATH",
    "APPDATA",
    "LOCALAPPDATA",
    "PROGRAMDATA",
    "PROGRAMFILES",
    "PROGRAMFILES(X86)",
    "COMMONPROGRAMFILES",
    "USERNAME",
    "USERDOMAIN",
    "COMPUTERNAME",
    "NUMBER_OF_PROCESSORS",
    "PROCESSOR_ARCHITECTURE",
    // Mac (the helper runs as its own launchd job there).
    "HOME",
    "USER",
    "LOGNAME",
    "SHELL",
    "TMPDIR",
    "LANG",
    "LC_ALL",
    "LC_CTYPE",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "NO_PROXY",
    "NODE_DISABLE_COMPILE_CACHE",
    "YUMI_STATE_DIR",
    "YUMI_CONFIG_PATH",
    "YUMI_GATEWAY_PORT",
  ].map((n) => n.toUpperCase()),
);
function safeChildEnv(env: NodeJS.ProcessEnv): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [key, value] of Object.entries(env)) {
    if (typeof value !== "string") continue;
    const upper = key.toUpperCase();
    const npmSetting =
      upper.startsWith("NPM_CONFIG_") && !/AUTH|TOKEN|PASSWORD|SECRET|CERT|KEY/.test(upper);
    if (CHILD_ENV_NAMES.has(upper) || npmSetting) out[key] = value;
  }
  return out;
}

/** The helper's commands start the NEW version: drop markers and the version this (old) process set. */
function withoutAgentMarker(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const out = { ...env };
  delete out.YUMI_AGENT_EXEC;
  delete out.YUMI_VERSION;
  return out;
}

function writeHelper(plan: YumiUpdatePlan): { script: string; params: string } {
  const dir = mkdtempSync(join(tmpdir(), "yumi-update-"));
  const script = join(dir, "yumi-update-helper.mjs");
  const params = join(dir, "params.json");
  writeFileSync(script, YUMI_UPDATE_HELPER_SCRIPT, { mode: 0o600 });
  // The environment (it can hold API keys) is handed to the helper process only, never written to disk.
  const { env: _env, ...onDisk } = plan;
  writeFileSync(params, `${JSON.stringify(onDisk)}\n`, { mode: 0o600 });
  mkdirSync(dirname(plan.log), { recursive: true });
  return { script, params };
}

/** yumi update in a terminal: runs the helper here, shows its progress, returns its exit code (0 ok, 3 rolled back). */
export function runYumiUpdateInConsole(plan: YumiUpdatePlan): number {
  const { script, params } = writeHelper(plan);
  const r = spawnSync(plan.node, [script, params], {
    stdio: "inherit",
    env: plan.env,
    windowsHide: true,
  });
  return r.status ?? 1;
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Mac: the helper as its own one-time launchd job. A process YUMI starts stays in YUMI's launchd coalition (kernel
 * tracking that survives "detached"), so the engine refuses to stop the service from it (MAC1: "Refusing to stop
 * LaunchAgent … from inside the same launchd service"), and launchd could end it together with YUMI. A job of its own
 * is outside both. The helper unloads this job as its last step.
 */
function startAsLaunchdJob(
  plan: YumiUpdatePlan,
  script: string,
  params: string,
): { method: "launchd"; pid: null } | null {
  const uid = typeof process.getuid === "function" ? process.getuid() : undefined;
  if (uid === undefined) return null;
  const label = `ai.yumi.update.${process.pid}.${Date.now()}`;
  const plist = join(dirname(script), `${label}.plist`);
  const output = join(dirname(plan.log), "yumi-update-helper.out");
  const args = [plan.node, script, params, label]
    .map((arg) => `<string>${escapeXml(arg)}</string>`)
    .join("");
  writeFileSync(
    plist,
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
      '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n' +
      `<plist version="1.0"><dict><key>Label</key><string>${escapeXml(label)}</string>` +
      `<key>ProgramArguments</key><array>${args}</array>` +
      "<key>RunAtLoad</key><true/><key>AbandonProcessGroup</key><true/>" +
      "<key>ProcessType</key><string>Interactive</string>" +
      `<key>StandardOutPath</key><string>${escapeXml(output)}</string>` +
      `<key>StandardErrorPath</key><string>${escapeXml(output)}</string>` +
      "</dict></plist>\n",
    { mode: 0o600 },
  );
  const r = spawnSync("launchctl", ["bootstrap", `gui/${uid}`, plist], {
    encoding: "utf8",
    timeout: 60_000,
    env: plan.env,
  });
  return r.status === 0 ? { method: "launchd", pid: null } : null;
}

/**
 * Starts the helper so it outlives the caller (it stops YUMI, updates, and starts YUMI again).
 * Windows: Node's "detached" child stays in the caller's job, and ending the scheduled task ends that job,
 * helper included (R50E). A process created through WMI (Win32_Process.Create) belongs to no such job.
 * Mac: the same holds for YUMI's launchd service; the helper runs as its own launchd job.
 */
export function startYumiUpdateInBackground(
  plan: YumiUpdatePlan,
  platform: NodeJS.Platform = process.platform,
): { method: "wmi" | "launchd" | "detached"; pid: number | null } {
  const { script, params } = writeHelper(plan);
  if (platform === "darwin") {
    const started = startAsLaunchdJob(plan, script, params);
    if (started) return started;
  }
  if (platform === "win32") {
    const commandLine = [plan.node, script, params].map((part) => `"${part}"`).join(" ");
    const ps =
      "$r = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = '" +
      commandLine.replaceAll("'", "''") +
      "' }; if ($r.ReturnValue -ne 0) { exit 1 }; Write-Output $r.ProcessId";
    const r = spawnSync(
      "powershell.exe",
      ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ps],
      { encoding: "utf8", windowsHide: true, timeout: 60_000, env: plan.env },
    );
    const pid = Number.parseInt(String(r.stdout ?? "").trim(), 10);
    if (r.status === 0 && Number.isSafeInteger(pid)) return { method: "wmi", pid };
  }
  const child = spawn(plan.node, [script, params], {
    detached: true,
    stdio: "ignore",
    env: plan.env,
    windowsHide: true,
  });
  child.unref();
  return { method: "detached", pid: child.pid ?? null };
}

/** Last line "RESULT …" of the update log, for the dashboard after YUMI restarts. */
export function readLastYumiUpdateResult(
  stateDir = resolveYumiStateDir(),
): { at: string; result: string; detail: string } | null {
  try {
    const lines = readFileSync(join(stateDir, "logs", "yumi-update.log"), "utf8")
      .trimEnd()
      .split("\n");
    for (let i = lines.length - 1; i >= 0 && i >= lines.length - 400; i--) {
      const m = /^(\S+) RESULT (ok|rolled-back|failed) ?(.*)$/.exec(lines[i]!);
      if (m) return { at: m[1]!, result: m[2]!, detail: m[3] ?? "" };
    }
  } catch {}
  return null;
}
