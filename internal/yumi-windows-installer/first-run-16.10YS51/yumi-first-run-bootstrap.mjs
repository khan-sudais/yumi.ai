import { randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/*
 * YUMI AI first-run configuration candidate.
 *
 * This module does not launch the Gateway or browser.
 * It creates only a fresh YUMI profile configuration.
 * Existing state is never overwritten.
 */

export function ensureYumiFirstRunConfig(homeDir = os.homedir()) {
  if (typeof homeDir !== "string" || !path.isAbsolute(homeDir)) {
    throw new Error("An absolute user home directory is required.");
  }

  const homeInfo = fs.lstatSync(homeDir, {
    throwIfNoEntry: false,
  });

  if (!homeInfo || !homeInfo.isDirectory()) {
    throw new Error("User home directory does not exist.");
  }

  const stateDir = path.join(homeDir, ".openclaw-yumi");
  const configPath = path.join(stateDir, "openclaw.json");

  // Protect any existing profile, including incomplete profiles.
  const currentState = fs.lstatSync(stateDir, {
    throwIfNoEntry: false,
  });

  if (currentState) {
    if (currentState.isSymbolicLink() || !currentState.isDirectory()) {
      throw new Error("Existing YUMI profile path is unsafe.");
    }

    const currentConfig = fs.lstatSync(configPath, {
      throwIfNoEntry: false,
    });

    if (!currentConfig) {
      throw new Error(
        "Existing YUMI profile has no configuration. " +
          "Manual review is required; no files were changed.",
      );
    }

    if (currentConfig.isSymbolicLink() || !currentConfig.isFile()) {
      throw new Error("Existing YUMI configuration is not a regular file.");
    }

    return {
      status: "preserved",
      configPath,
    };
  }

  const token = randomBytes(32).toString("base64");

  const config = {
    gateway: {
      mode: "local",
      bind: "loopback",
      port: 18790,
      auth: {
        mode: "token",
        token,
      },
    },
  };

  let created = false;

  fs.mkdirSync(stateDir, {
    recursive: false,
    mode: 0o700,
  });

  try {
    fs.writeFileSync(configPath, JSON.stringify(config, null, 2) + "\n", {
      encoding: "utf8",
      flag: "wx",
      mode: 0o600,
    });

    created = true;
  } finally {
    if (!created) {
      // Remove only the newly-created empty directory.
      try {
        fs.rmdirSync(stateDir);
      } catch {
        // Preserve unexpected contents for manual inspection.
      }
    }
  }

  return {
    status: "created",
    configPath,
  };
}
