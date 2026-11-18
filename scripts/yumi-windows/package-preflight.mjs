import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const pkg = JSON.parse(readFileSync(path.join(root, "package.json"), "utf8"));

console.log("=== YUMI WINDOWS PACKAGE PREFLIGHT ===");

console.log("Internal package:", pkg.name);
console.log("Version:", pkg.version);
console.log("YUMI entry point:", pkg.bin?.yumi ?? "missing");

if (pkg.bin?.yumi !== "yumi.mjs") {
  console.error("FAIL: Unexpected YUMI CLI entry point.");
  process.exit(1);
}

const npmCli = path.join(
  path.dirname(process.execPath),
  "node_modules",
  "npm",
  "bin",
  "npm-cli.js",
);

if (!existsSync(npmCli)) {
  console.error("FAIL: npm CLI missing from portable Node.");
  process.exit(1);
}

console.log("\nInspecting npm distribution contents...");
console.log("No package will be published.");
console.log("No lifecycle scripts will be executed.");

const result = spawnSync(
  process.execPath,
  [npmCli, "pack", "--dry-run", "--json", "--ignore-scripts"],
  {
    cwd: root,
    encoding: "utf8",
    timeout: 180000,
    maxBuffer: 32 * 1024 * 1024,
    windowsHide: true,
  },
);

if (result.error || result.status !== 0) {
  console.error("FAIL: Package dry-run could not complete.");
  console.error("Exit code:", result.status ?? "unknown");
  console.error("Raw diagnostic output suppressed.");
  process.exit(1);
}

let pack;

try {
  pack = JSON.parse(result.stdout)[0];
} catch {
  console.error("FAIL: Invalid package dry-run JSON.");
  process.exit(1);
}

if (!pack || !Array.isArray(pack.files)) {
  console.error("FAIL: Missing package inventory.");
  process.exit(1);
}

const paths = pack.files.map((file) => file.path.replaceAll("\\", "/"));

const entries = new Set(paths);

const required = [
  "yumi.mjs",
  "openclaw.mjs",
  "LICENSE",
  "THIRD_PARTY_NOTICES.md",
  "dist/control-ui/index.html",
];

console.log("\n=== REQUIRED RELEASE FILES ===");

let failed = false;

for (const filename of required) {
  const present = entries.has(filename);
  console.log(present ? "PASS" : "MISSING", filename);

  if (!present) failed = true;
}

const declaredBundles = pkg.bundledDependencies ?? pkg.bundleDependencies ?? [];

console.log("\n=== BUNDLED DEPENDENCY VERIFICATION ===");

if (!Array.isArray(declaredBundles)) {
  console.error("FAIL: Invalid bundled dependency declaration.");
  failed = true;
}

const bundles = Array.isArray(declaredBundles) ? declaredBundles : [];

const validPackageName = /^(?:@[a-zA-Z0-9._-]+\/)?[a-zA-Z0-9._-]+$/;

if (bundles.some((name) => typeof name !== "string" || !validPackageName.test(name))) {
  console.error("FAIL: Invalid bundled package name.");
  failed = true;
}

const prefixes = bundles.map((name) => `node_modules/${name}/`);

const bundledFiles = paths.filter((filename) => filename.startsWith("node_modules/"));

const unexpectedBundles = bundledFiles.filter(
  (filename) => !prefixes.some((prefix) => filename.startsWith(prefix)),
);

const missingBundles = bundles.filter(
  (name) => !paths.some((filename) => filename.startsWith(`node_modules/${name}/`)),
);

console.log("Declared bundled packages:", bundles.length);
console.log("Bundled dependency files:", bundledFiles.length);
console.log("Unexpected dependency files:", unexpectedBundles.length);
console.log("Missing declared bundles:", missingBundles.length);

if (unexpectedBundles.length > 0 || missingBundles.length > 0) {
  console.error("FAIL: Bundled dependency inventory does not match manifest.");
  failed = true;
}

console.log("\n=== SENSITIVE PATH EXCLUSION CHECK ===");

const forbidden = paths.filter(
  (filename) =>
    filename.startsWith("internal/yumi-docs/") ||
    filename.startsWith(".openclaw-yumi/") ||
    filename.startsWith(".git/") ||
    /(^|\/)\.env($|\.)/i.test(filename) ||
    /(^|\/)(id_rsa|id_ed25519|private\.key)(\/|$|\.)/i.test(filename),
);

console.log("Sensitive or internal paths:", forbidden.length);

if (forbidden.length > 0) {
  console.error("FAIL: Package contains paths requiring security review.");
  failed = true;
}

console.log("\n=== PACKAGE SUMMARY ===");
console.log("Files:", pack.files.length);
console.log(
  "Package size:",
  typeof pack.size === "number" ? (pack.size / 1024 / 1024).toFixed(2) + " MiB" : "unknown",
);
console.log(
  "Unpacked size:",
  typeof pack.unpackedSize === "number"
    ? (pack.unpackedSize / 1024 / 1024).toFixed(2) + " MiB"
    : "unknown",
);

console.log("\nIMPORTANT:");
console.log("This verifies the npm file inventory only.");
console.log("Runtime dependencies, plugins, native modules,");
console.log("Node.js and customer installer are not yet verified.");
console.log("A separate full-payload security audit is required.");

console.log(failed ? "\nPREFLIGHT FAILED" : "\nPREFLIGHT PASSED");

if (failed) process.exitCode = 1;
