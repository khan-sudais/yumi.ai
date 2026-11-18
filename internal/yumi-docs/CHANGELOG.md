# YUMI AI — Development Changelog

This is an engineering history, **not** a public release changelog. Update with exact commit hashes after each Git push.

## 2026-10-28 — Independent source foundation (pushed)

- Created an independent private `khan-sudais/yumi.ai` GitHub repository and imported a complete source snapshot.
- Initial commit `b8622bc514cab12fb6ca02e0589ad4d94848f46e` verified against remote `main` using `git ls-remote`.
- Maintained original OpenClaw backup, attribution and notices; upstream GitHub Actions moved out of the active workflow directory.
- Introduced `yumi.mjs`, separate profile/state and Gateway port `18790`.
- Added CLI and Gateway update restrictions; implementation should receive automated regression coverage.
- Installed dependencies (`pnpm 12.15.0`, 1,471 packages in the installation output), completed full build, and verified `node .\yumi.mjs --version`.
- Retained compatibility-sensitive internal package name `openclaw` while exposing YUMI CLI binary name. This is temporary and must not be changed casually.

## 2026-10-28 — Security baseline (review incomplete)

- Gitleaks 8.30.1 produced 184,121 potential matches across 212 source files.
- 183,028 matches were in translation memory JSONL; further matches were in test fixtures and other source.
- Verified all 212 flagged files matched the unchanged original source snapshot; this does **not** establish that every finding is benign.
- Scan report is stored outside the repository on the developer Desktop; never commit or share the raw report.
- A targeted credential review remains required prior to customer release.

## 2026-10-28 — Initial UI branding (local, not yet pushed)

Changed source files:

- `packages/gateway-protocol/src/theme.ts` — YUMI default brand, neutral mark, dots, disable upstream community links by default.
- `ui/index.html` — browser title and initial page colors.
- `ui/public/manifest.webmanifest` — PWA name/colors and SVG icon URL.
- `ui/public/yumi-mark.svg` — initial temporary Y monogram.
- `ui/src/components/app-sidebar-render.ts` — conditional YUMI brand image in sidebar workspace header.
- `ui/src/styles/base.css` — dark/light background, primary, accent, ring, hover, muted and subtle colors.

Verification: targeted frontend production builds returned exit code `0`; `git diff --check` passed. Browser screenshots confirmed the Gateway-connected UI, with remaining upstream elements.

## 2026-10-28 — Gateway integration (local runtime)

- Configured a YUMI-specific cryptographically random Gateway token at `%USERPROFILE%\.openclaw-yumi\openclaw.json` (do not record token value).
- Foreground YUMI Gateway reached `[gateway] ready` on the separated instance; connected browser successfully.
- Local model catalog network fetch timed out in logs without aborting Gateway startup.
- UI displayed `No models available` in the observed session; model/provider setup remains unfinished.

## 2026-10-28 — Update interface discovery (read-only)

- Inspected `ui/src/pages/config/updates-page.ts`, `ui/src/pages/config/updates.ts` and `src/gateway/server-methods/update.ts`.
- Confirmed legacy `Update now` and Stable/Beta/Dev controls remain in the UI and still call the old update flow.
- Confirmed profile guard against `update.run` exists in source. Do **not** click the update button until safe UI replacement and tests are complete.

## Next checkpoint

1. Add and verify internal docs package exclusion.
2. Replace upstream update controls with a safe YUMI-specific placeholder/status page; test server-side guards.
3. Verify full/targeted build, test changed UI, document results.
4. Commit and push the initial frontend changes and handbook to private GitHub.

## Entry template

```
### YYYY-MM-DD — Change title
Reason:
Files:
Validation:
Known limits:
Commit:
```

## Checkpoint - Initial YUMI frontend and safe updates screen

Date: 2026-10-28

Completed:
- YUMI browser title, application branding, and SVG mark.
- Navy and violet base theme customization.
- Original community promotion disabled by default.
- Original Updates screen replaced with YUMI information page.
- YUMI Gateway and browser dashboard connected successfully.
- New Updates page visually verified.
- Frontend and Gateway UI builds passed.
- Internal documentation excluded from npm package audit.

Known remaining work:
- Complete UI/UX redesign and theme consistency.
- Review all update pathways and add regression tests.
- Configure AI models and customer onboarding.
- Implement licensing, installers, and YUMI release infrastructure.

## YUMI UI Redesign - Phase 10

Date: 2026-10-29

- Added persistent YUMI AI workspace branding above the agent selector.
- Preserved customizable agent names and existing navigation.
- Replaced the yellow welcome avatar with the YUMI SVG mark.
- Added the YUMI welcome heading and active-agent description.
- Verified the sidebar and chat homepage visually.
- Resolved Gateway UI HTTP 503 by explicitly configuring
  gateway.controlUi.root to the built dist/control-ui directory.
- Verified that chat composer and suggestion buttons remain visible.

Pending:
- Configure and test an AI model provider.
- Improve model onboarding and remaining inherited branding.
- Complete update security review and release packaging.


## Phase 11 - Default Workspace Branding

- Added YUMI platform identity to the default AGENTS.md template.
- Preserved customizable agent names and model providers.
- Preserved accurate OpenClaw attribution when relevant.
- Existing customer workspaces are not overwritten automatically.
- Fresh-install template propagation still requires testing.

## Phase 11 - First-Run YUMI Branding

- Updated BOOTSTRAP.md user-facing introduction to YUMI AI.
- Updated first-run setup wording while preserving behavior.
- Changed the IDENTITY.md example avatar to a neutral filename.
- Preserved existing OpenClaw technical commands and configuration keys.
- Fresh-install workspace creation still requires an isolated test.

## Phase 12 - Bilingual YUMI UI

- Localized seven Model Setup branding messages.
- Added twelve YUMI UI translation keys.
- Connected sidebar, chat welcome, and Updates page
  to the existing Control UI translation system.
- Added valid Simplified Chinese translation records.
- Updated zh-CN translation metadata.
- Refreshed fallback catalog metadata.
- Preserved other supported language options.
- Confirmed scoped zh-CN check and frontend build.
- Visually reviewed English/Chinese welcome screens,
  Chinese Updates page, and Chinese Agents page.
- Recorded remaining model-loading warning.
- Deferred cosmetic changes to Version 2.
- Full multi-locale check has known secondary-language
  fallback coverage limitations.

## Phase 13 - Live Model Verification

Date: 2026-10-29

### Verified

- Local YUMI Gateway responded successfully over HTTP.
- Gateway models.list request completed successfully.
- Live model catalog reported 267 discovered models.
- Provider volcengine reported ready.
- Provider volcengine-plan reported ready.
- Provider acp-copilot reported unavailable.
- No providers remained pending.
- Existing Ark Coding Plan model completed a real chat test.
- Chat response matched the requested text in 9 seconds.
- No source code or provider configuration changes were required.

### Known Issues and Limitations

- Model catalog reported refreshFailed=true.
- The unavailable acp-copilot provider is a likely contributor.
- Exact failure details have not been fully investigated.
- Model switching and new provider onboarding are not yet tested.
- Long-term Gateway stability remains unverified.
- Local process and listener checks previously gave
  inconsistent results and need follow-up.
- Possible visible SVG text artifacts need confirmation.

### Version 1 Decision

Preserve OpenClaw model discovery and authentication.
Do not globally suppress refresh errors.
Do not remove providers or overwrite credentials.
Keep the issue visible in internal release tracking.
Prioritize customer onboarding, installation, security,
startup reliability, and regression tests.

### Version 2 Backlog

- Further cosmetic interface refinements
- Improved presentation of optional-provider failures
- Additional language coverage
- Advanced model management UX

### Next Phase

Design the minimum reliable YUMI customer onboarding
and installation workflow without breaking OpenClaw
backend compatibility.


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
