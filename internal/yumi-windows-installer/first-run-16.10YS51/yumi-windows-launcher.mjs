import { spawn, execFile } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { ensureYumiFirstRunConfig } from "./yumi-first-run-bootstrap.mjs";

// Sandbox candidate only. Installed layout must contain runtime/node.exe and yumi.mjs.
const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const nodeExe = path.join(appDir, "runtime", "node.exe");
const yumiCli = path.join(appDir, "yumi.mjs");
const port = 18790;

function gatewayHealth() {
  return new Promise((resolve) => {
    execFile(
      nodeExe,
      [yumiCli, "--profile", "yumi", "gateway", "health"],
      {
        cwd: appDir,
        windowsHide: true,
        timeout: 12000,
        maxBuffer: 65536,
      },
      (error) => resolve(!error),
    );
  });
}

function isPortBusy() {
  return new Promise((resolve) => {
    const socket = net.connect({ host: "127.0.0.1", port });
    let completed = false;
    const finish = (value) => {
      if (completed) return;
      completed = true;
      socket.destroy();
      resolve(value);
    };
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
    socket.setTimeout(1000, () => finish(false));
  });
}

function spawnGateway() {
  return new Promise((resolve, reject) => {
    const child = spawn(
      nodeExe,
      [
        yumiCli,
        "--profile",
        "yumi",
        "gateway",
        "run",
        "--bind",
        "loopback",
        "--port",
        String(port),
      ],
      {
        cwd: appDir,
        detached: true,
        windowsHide: true,
        stdio: "ignore",
      },
    );
    child.once("error", reject);
    child.once("spawn", () => {
      child.unref();
      resolve();
    });
  });
}

function openYumiDashboard() {
  return new Promise((resolve, reject) => {
    const child = spawn(nodeExe, [yumiCli, "--profile", "yumi", "dashboard"], {
      cwd: appDir,
      windowsHide: true,
      stdio: "ignore",
    });
    child.once("error", reject);
    child.once("exit", (code) => resolve(code === 0));
  });
}

async function main() {
  if (process.platform !== "win32") throw new Error("This candidate is for Windows only.");
  for (const required of [nodeExe, yumiCli]) {
    if (!fs.existsSync(required))
      throw new Error(`Missing installed component: ${path.basename(required)}`);
  }
  // Create a fresh profile only when YUMI has no existing state.
  // Never replace a customer's configuration or credentials.
  const firstRun = ensureYumiFirstRunConfig();
  console.log(`YUMI first-run configuration: ${firstRun.status}.`);
  let healthy = await gatewayHealth();
  if (!healthy) {
    if (await isPortBusy()) {
      throw new Error(
        "Port 18790 is occupied but YUMI health failed. Refusing to replace another process.",
      );
    }
    console.log("Starting the YUMI Gateway on local port 18790.");
    await spawnGateway();
    for (let i = 0; i < 16; i++) {
      await delay(1500);
      healthy = await gatewayHealth();
      if (healthy) break;
    }
    if (!healthy) {
      throw new Error(
        "YUMI Gateway did not become healthy. Complete YUMI onboarding or use its diagnostic CLI.",
      );
    }
  }
  // Use the existing CLI to open the authenticated dashboard; never put tokens in shortcut arguments.
  const opened = await openYumiDashboard();
  if (!opened) throw new Error("YUMI dashboard could not be opened. No installer was launched.");
  console.log("YUMI dashboard command completed.");
}

main().catch((error) => {
  console.error(`YUMI start failed: ${error.message}`);
  process.exitCode = 1;
});
