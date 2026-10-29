# YUMI AI - Master Development Status

Updated: 2026-10-29
Project: YUMI AI commercial fork
Repository: https://github.com/khan-sudais/yumi.ai
Branch: main
Last verified checkpoint: b6381942

## Project Goal

Develop YUMI AI as a branded, customer-friendly AI agent
application based on the OpenClaw framework.

Preserve upstream license requirements, attribution,
technical compatibility, and supported integrations.

## Current Working Development Environment

- Windows development machine
- Repository: ~/Desktop/yumi.ai
- Portable Node.js: v24.22.1
- YUMI Gateway: 127.0.0.1:18790
- Original OpenClaw Gateway: 18789
- YUMI state: ~/.openclaw-yumi
- YUMI CLI entry: yumi.mjs
- Local dashboard assets: dist/control-ui
- gateway.controlUi.root explicitly configured locally
- GitHub remote: khan-sudais/yumi.ai

Never overwrite the original OpenClaw installation.

## Completed and Verified

- Independent YUMI source fork and private GitHub repo
- Initial source build and Control UI build
- YUMI-specific local state and Gateway
- Basic upstream update protections
- YUMI logo, theme, sidebar, and welcome screen
- Custom YUMI Updates information page
- Internal developer handbook
- npm packaging excludes internal developer documentation
- Volcengine Ark Coding Plan connected and chat tested
- Default YUMI agent branding instructions
- Fresh workspace bootstrap test passed
- Existing customer instructions preserved by setup
- Updated AGENTS.md and BOOTSTRAP.md templates
- Updated templates confirmed inside npm package
- Last successful GitHub commit: b6381942

## Internationalization Decision

Reuse the existing OpenClaw Control UI i18n system.

- Primary commercial languages: English and zh-CN
- Keep browser-language auto-detection
- Keep the user's manually selected language preference
- Keep English fallback for untranslated strings
- Preserve other supported languages for now
- Do not create a second language-selection system
- Do not edit generated virtual locale output manually
- Locate canonical translation source before editing
- Translate and test all new customer-facing YUMI copy
  in English and Simplified Chinese
- Do not confuse UI language with AI model response language
- Do not rename internal protocol or storage identifiers
  merely for cosmetic branding

## Next Development Priorities

### Phase 12 - Customer Onboarding and Languages

- Inspect canonical translation generation
- Replace user-facing OpenClaw branding in model setup
- Add matching en and zh-CN translations
- Verify browser detection and language preference
- Test English and Simplified Chinese UI
- Retain existing provider connection features

### Phase 13 - Product UI and Agent Management

- Improve model setup and model switching
- Review agent identity and settings UX
- Complete remaining customer-facing branding
- Test chats, sessions, agents, and tools
- Check mobile and desktop responsive layout

### Phase 14 - Security and Reliability

- Audit all update and recovery pathways
- Test YUMI-only update restrictions
- Review secret handling and credential storage
- Review inherited secret-scanner findings
- Test source, package, and clean-install behavior
- Add automated regression and smoke tests
- Restore safe YUMI-owned CI workflows

### Phase 15 - Customer Installers and Releases

- Windows installer and startup management
- macOS installation and startup management
- Fresh install, upgrade, and rollback tests
- Package contents and documentation checks
- Code signing and release verification
- Own release/update distribution infrastructure
- Preserve open-source licenses and notices

### Phase 16 - Commercial Product

- Decide BYOK vs YUMI-managed model access
- Customer onboarding and account architecture
- Licensing and commercial terms
- Billing, limits, and usage reporting if managed
- Customer isolation and data security
- Support, diagnostics, and recovery process

## Important Release Boundaries

The working local prototype is NOT yet a commercial release.

Do not claim installer readiness, multi-tenant isolation,
secure customer billing, or complete update safety until
those features have been implemented and tested.

Keep private configurations, API keys, credentials,
and customer data out of GitHub and installer archives.

## Development Rules

1. Preserve original OpenClaw installation and state.
2. Make focused changes to YUMI only.
3. Maintain working GitHub checkpoints.
4. Inspect existing code before changing interfaces.
5. Never bulk replace OpenClaw internal identifiers.
6. Build and test affected code before committing.
7. Update CHANGELOG and CUSTOMIZATION_REGISTRY.
8. Keep internal documentation out of customer packages.
9. Use original OpenClaw license and attribution correctly.
10. Update this file when a milestone changes status.

## Next Step

Step 12.5 - Identify authoritative locale source and
verify browser detection, stored preferences, and fallback.

Then implement bilingual YUMI model-setup copy.

## Phase 12 - Bilingual UI Validation

Date: 2026-10-29
Status: Source localized, build successful, browser checks partial.

### Verified

- English and Simplified Chinese interface switching works.
- YUMI sidebar and new-session welcome screens display correctly.
- Chinese Updates page visually reviewed.
- Chinese Agents settings page visually reviewed.
- All 19 YUMI zh-CN translation entries preserved and verified.
- Scoped zh-CN translation check passed.
- General i18n structural verification passed.
- Control UI production build passed.
- Existing Ark Coding Plan model remains selected.
- Working Control UI backed up before rebuild.

### Not Yet Fully Verified

- Model Setup screen in both languages.
- New provider authentication and model switching.
- Full end-to-end chat test after language switching.
- All update mechanisms and recovery pathways.
- Clean customer installation on Windows and macOS.

### Known Issue

The Agents settings screenshot contains a red model-loading
warning. Investigate model catalog loading, availability,
and switching before declaring Version 1 customer-ready.
Do not overwrite existing provider credentials.

### Known Localization Limitation

English and zh-CN are the primary Version 1 languages.
The other 19 non-English locales currently have 19
English fallback keys each for these new YUMI messages.

The full upstream multi-locale i18n check remains failing
for this known coverage gap. Do not bypass or delete
the upstream validation. Use the scoped zh-CN check
for bilingual development and retain the strict global
check as an outstanding release-quality task.

### Version 1 Scope

- YUMI branding in core customer-facing screens
- English and Simplified Chinese as priority languages
- Reuse existing language detection and preferences
- Preserve provider connections, agents, and tools
- Reliable customer onboarding and model configuration
- Security and credential-handling review
- Safe installer, upgrades, and rollback process
- Required licensing and attribution
- Focused regression and smoke tests

### Version 2 Backlog

- Finish remaining cosmetic branding details and icons
- Improve typography, spacing, and visual polish
- Expand translations for secondary languages
- Improve onboarding and settings user experience
- Add optional advanced personalization features
- Explore additional managed commercial services

### Compatibility Rules

- Never globally replace OpenClaw internal identifiers.
- Keep existing protocol, package, storage, and RPC names
  unless a tested migration requires changing them.
- Keep the original OpenClaw installation isolated.
- Maintain YUMI-specific branding in presentation layers.
- Keep upstream license notices and attribution.
- Document each customized file for future upstream merges.
- Avoid changing working provider authentication without
  focused tests and a rollback path.
- Keep developer documentation out of customer packages.

### Frontend Performance Watch

The Phase 12 production UI build passed. Startup CSS
had 402 bytes of remaining configured advisory headroom
as reported by the build. Monitor future styling growth.

### Next Milestone

Checkpoint the bilingual work in private GitHub, then
investigate the model-loading warning and begin the
minimum reliable customer onboarding workflow.

This section supersedes earlier interim next-step notes.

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
