// YUMI AI update helper: a standalone script (Node built-ins only) that the updater writes to a temporary folder
// and runs from there, because npm replaces YUMI's own program files while it works. It must never import anything
// from the installed package. Plain string concatenation only (no template literals) so it can live in String.raw.
//
// Steps: stop the background YUMI (if it was running) -> npm install -g yumi-ai@target (fastest registry first) ->
// check the installed version -> if anything failed, install the previous version again -> start YUMI again and
// wait until its port answers. On Windows the scheduled task is stopped and started with schtasks.exe directly (as
// the upstream updater does): the full "yumi gateway stop" waits for the whole service to end, and this helper,
// started by the service itself, is still counted as part of it. The task state is checked after both, because
// the task ignores a start while Windows still counts it as running. Log lines stay ASCII (Windows consoles).
// Every step is written to the update log; the last line is "RESULT ok|rolled-back|failed ...".
export const YUMI_UPDATE_HELPER_SCRIPT = String.raw`
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const p = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
// Windows: started through WMI, this process may not have YUMI's environment; add the safe settings it was given.
const childEnv = Object.assign({}, process.env, p.childEnv || {});
// Mac: a launchd job starts with a bare PATH; npm's install scripts need this Node first on it.
if (process.platform !== "win32") {
  childEnv.PATH = path.dirname(p.node) + path.delimiter + (childEnv.PATH || "/usr/bin:/bin:/usr/sbin:/sbin");
}
const consoleMode = p.mode === "console";
// Where the customer types commands.
const shell = process.platform === "darwin" ? "Terminal" : "Command Prompt";
fs.mkdirSync(path.dirname(p.log), { recursive: true });
const logFd = fs.openSync(p.log, "a");

function log(line) {
  fs.writeSync(logFd, new Date().toISOString() + " " + line + "\n");
  if (consoleMode) process.stdout.write(line + "\n");
}

function sleep(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e && e.code === "EPERM";
  }
}

function run(args, timeoutS, showOutput) {
  const r = spawnSync(p.node, args, {
    stdio: ["ignore", showOutput && consoleMode ? "inherit" : logFd, showOutput && consoleMode ? "inherit" : logFd],
    timeout: timeoutS * 1000,
    windowsHide: true,
    env: childEnv,
  });
  return r.status === 0 && !r.error;
}

function runTool(cmd, args, timeoutS) {
  const r = spawnSync(cmd, args, { stdio: ["ignore", logFd, logFd], timeout: timeoutS * 1000, windowsHide: true, env: childEnv });
  return r.status === 0 && !r.error;
}

// Windows Task Scheduler state of YUMI's task, the same on every Windows language (COM, like the gateway's own
// service code): 1 disabled, 2 queued, 3 ready (not running), 4 running; null when it cannot be read.
function taskState() {
  const ps = "$s=New-Object -ComObject Schedule.Service;$s.Connect();[int]$s.GetFolder('\\').GetTask($env:YUMI_TASK_NAME).State";
  const r = spawnSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", ps], {
    encoding: "utf8",
    timeout: 60000,
    windowsHide: true,
    env: Object.assign({}, childEnv, { YUMI_TASK_NAME: p.windowsTaskName }),
  });
  const n = parseInt(String(r.stdout || "").trim(), 10);
  return Number.isFinite(n) ? n : null;
}

function stopService() {
  if (p.windowsTaskName) {
    const ok = runTool("schtasks.exe", ["/End", "/TN", p.windowsTaskName], 60);
    // The task ignores a new start while Windows still counts it as running (IgnoreNew), so wait until it is not.
    for (let i = 0; i < 30; i++) {
      const s = taskState();
      if (s !== 4 && s !== 2) break;
      sleep(2000);
    }
    return ok;
  }
  return run([p.entry, "gateway", "stop", "--force"], 180, false);
}

function startService() {
  if (!p.windowsTaskName) return run([p.entry, "gateway", "start"], 180, false);
  const checkMs = (Number(p.taskCheckS) > 0 ? Number(p.taskCheckS) : 30) * 1000;
  for (let attempt = 1; attempt <= 3; attempt++) {
    runTool("schtasks.exe", ["/Run", "/TN", p.windowsTaskName], 60);
    const t0 = Date.now();
    let s = taskState();
    while (s !== 4 && s !== null && Date.now() - t0 < checkMs) {
      sleep(1000);
      s = taskState();
    }
    if (s === 4) {
      log("  the YUMI AI task is running" + (attempt > 1 ? " (start attempt " + attempt + ")" : ""));
      return true;
    }
    // Cannot read the state: the port wait below decides.
    if (s === null) return true;
    log("  the YUMI AI task did not start (task state " + s + "); starting it again");
  }
  return false;
}

function portAnswers(port) {
  const probe = "const s=require('net').connect(" + port + ",'127.0.0.1');" +
    "s.on('connect',()=>process.exit(0));s.on('error',()=>process.exit(1));setTimeout(()=>process.exit(1),3000);";
  const r = spawnSync(p.node, ["-e", probe], { stdio: "ignore", timeout: 10000, windowsHide: true });
  return r.status === 0;
}

function installedVersion() {
  try {
    return JSON.parse(fs.readFileSync(path.join(p.pkgRoot, "package.json"), "utf8")).version || null;
  } catch {
    return null;
  }
}

// npm 12 blocks install scripts that are not allowed by name (npm 11 only warned). YUMI's own (clean-up after an
// update) and those of the packages it brings are the ones npm 11 runs today; both npm versions accept the option.
const ALLOW_SCRIPTS = "--allow-scripts=yumi-ai,koffi,esbuild,protobufjs,baileys,@google/genai";

function install(version) {
  for (const registry of p.registries) {
    log("Installing YUMI AI " + version + " from " + registry + " ...");
    const ok = run(
      [p.npmCli, "install", "-g", "yumi-ai@" + version, "--registry=" + registry, "--prefix", p.prefix,
        ALLOW_SCRIPTS, "--no-fund", "--no-audit", "--loglevel=warn"],
      p.installTimeoutS,
      true,
    );
    if (ok && installedVersion() === version) return true;
    log("  that did not work" + (ok ? " (installed version is " + installedVersion() + ")" : ""));
  }
  return false;
}

function works(version) {
  const r = spawnSync(p.node, [p.entry, "--version"], { encoding: "utf8", timeout: 120000, windowsHide: true, env: childEnv });
  return r.status === 0 && String(r.stdout).indexOf(version) !== -1;
}

let result = "failed";
let detail = "";
try {
  log("YUMI AI update: " + p.previous + " -> " + p.target);
  if (p.service) {
    log("Stopping YUMI AI ...");
    if (!stopService()) log("  the stop command reported a problem; continuing");
  }
  for (const pid of p.waitPids || []) {
    for (let i = 0; i < 240 && alive(pid); i++) sleep(500);
    if (alive(pid)) log("  process " + pid + " (YUMI AI) is still running after 2 minutes; trying anyway");
  }
  if (install(p.target) && works(p.target)) {
    result = "ok";
    detail = p.target;
  } else {
    log("The new version could not be installed. Putting back YUMI AI " + p.previous + " ...");
    if (installedVersion() === p.previous && works(p.previous)) {
      result = "rolled-back";
      detail = p.previous + " (npm left the previous version in place)";
    } else if (install(p.previous) && works(p.previous)) {
      result = "rolled-back";
      detail = p.previous;
    } else {
      detail = "YUMI AI could not be installed. Run in " + shell + ": npm install -g yumi-ai@" + p.previous;
    }
  }
} catch (e) {
  detail = String(e && e.message ? e.message : e);
} finally {
  if (p.service) {
    log("Starting YUMI AI ...");
    if (!startService()) log("  the start command reported a problem");
    if (p.port) {
      let up = false;
      const started = Date.now();
      // Windows can need several minutes to load YUMI right after an update (about 4 minutes was seen); wait up to
      // p.startWaitS seconds (10 minutes by default).
      const waitMs = (Number(p.startWaitS) > 0 ? Number(p.startWaitS) : 600) * 1000;
      while (!up && Date.now() - started < waitMs) {
        up = portAnswers(p.port);
        if (!up) sleep(3000);
      }
      const secs = Math.round((Date.now() - started) / 1000);
      log(up
        ? "  YUMI AI is running again (" + secs + " s)"
        : "  YUMI AI was started but is not answering yet after " + secs + " s. It may still be loading. " +
          "If the dashboard does not open in a few minutes, run in " + shell + ": yumi gateway start");
    }
  }
  log("RESULT " + result + " " + detail);
  fs.closeSync(logFd);
  // This script and its parameters lived in a private temporary folder; remove it.
  try {
    fs.rmSync(path.dirname(process.argv[2]), { recursive: true, force: true });
  } catch {}
}
// Mac: this helper ran as its own one-time launchd job (outside YUMI's service); unload that job. launchd ends
// this process with it, so it is the very last step.
if (process.argv[3] && process.platform === "darwin" && typeof process.getuid === "function") {
  spawnSync("launchctl", ["bootout", "gui/" + process.getuid() + "/" + process.argv[3]], { timeout: 30000 });
}
process.exit(result === "ok" ? 0 : result === "rolled-back" ? 3 : 1);
`;
