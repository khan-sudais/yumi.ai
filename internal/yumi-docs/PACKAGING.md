# YUMI AI — Internal Documentation Packaging Policy

**Goal:** Keep `internal/yumi-docs/` in the private developer repository, but exclude it from every customer distribution.

## What is and is not guaranteed

- Keeping docs in `internal/` does **not** exclude them by itself.
- A private Git repository limits source access to authorized collaborators. Source archives/clones still include the docs.
- A `.gitignore` rule would remove docs from normal source tracking, contradicting our desire to keep them in the repository.
- An `.npmignore` rule might not be sufficient for custom Windows/macOS installers and may interact with the package's `files` allowlist. Do not blindly add it without inspecting the packaging manifest.
- At the time this document was created, no production installers or customer npm release packages had been validated. Therefore exclusion is an **unverified release requirement**, not an implemented guarantee.

## Required exclusion list

- `internal/yumi-docs/**`
- `.git/**` and developer build artifacts
- `*.log`, raw scans, local developer caches, local `.env*` secrets
- local YUMI/OpenClaw state/config, tokens, credentials and signing keys
- developer-only scripts or test artifacts unless specifically required

Do **not** exclude required `LICENSE` or third-party attribution notices.

## Verification before release

1. Inspect root `package.json` `files`, `scripts`, and package manager pack configuration.
2. Add an explicit exclusion in the actual npm and/or native packaging configuration, without broad changes to unrelated files.
3. Run `npm pack --dry-run --ignore-scripts --json` in the root, and parse the returned `files[].path` entries. **Fail** if any entry begins `internal/yumi-docs/`.
4. Open the final `.tgz` package as an archive and independently confirm absence of docs and secrets. A dry run is not a substitute for artifact inspection.
5. Inspect final Windows (`.exe`, `.msi`, etc.) and macOS (`.dmg`, `.pkg`, `.app`) payloads, including resource archives, to confirm the same exclusion.
6. Make this a mandatory automated release gate, and rerun it whenever package scripts or installer tools change.
7. Verify customer help is a separate sanitized documentation set, if needed.

## Additional release protections

- Keep GitHub Actions under deliberate, reviewed YUMI workflow configurations. Old upstream workflow directory was disabled in the initial source import.
- Sign release artifacts and verify integrity, where platform capabilities permit.
- Never rely on only hiding UI elements to enforce licensing or update policy.
- Maintain a record of exactly which commit produced each artifact.

## Next action

After this handbook is saved, **inspect the existing root package manifest and the pack dry-run file list**. If docs appear in the package, implement a targeted packaging exclusion and retest before treating this policy as complete.

## Phase 14 - Windows Startup Fallback Verified

Date: 2026-10-29

### Confirmed Findings

- YUMI uses its own profile and configuration directory.
- Gateway port is configured as 18790.
- The Windows Gateway installation command completed
  with a success message in its local output log.
- Windows Scheduled Task named "OpenClaw Gateway"
  remains registered and was not replaced.
- No "YUMI AI Gateway" scheduled task was found.
- Windows Startup folder contains "YUMI AI Gateway.vbs".
- Isolated YUMI state contains "gateway.cmd".
- The generated command script references the Gateway,
  YUMI identity, Node.js and port 18790.
- The dashboard returned HTTP 200 during verification.
- No source code changes were required.

### Installation Architecture

The installation appears to have used OpenClaw's
existing Windows Startup-folder fallback.

This should be preserved for development while
customer packaging and lifecycle management are designed.

Startup-folder execution depends on Windows user sign-in.
It is not equivalent to a pre-login Windows service.

### Outstanding Version 1 Tests

- Startup automatically after Windows user sign-in.
- Confirm the launcher starts the intended YUMI runtime.
- Confirm no collision with original OpenClaw.
- Gateway recovery after unexpected process exit.
- Safe stopping and restarting.
- Safe uninstallation without affecting OpenClaw.
- Clean-machine installation and first-run onboarding.
- Runtime dependency packaging and upgrade/rollback.
- Security, credentials and distribution audit.

### Safety Requirements

- Do not remove or replace the original OpenClaw task.
- Do not rename core OpenClaw protocols or packages.
- Keep customer credentials outside release packages.
- Keep YUMI state and service identity isolated.
- Do not claim customer installer readiness yet.

### Next Development Priority

Design a Windows customer installation workflow using
the existing OpenClaw runtime and installation mechanisms.
Add only the YUMI-specific packaging and onboarding
components required for a reliable Version 1 release.
