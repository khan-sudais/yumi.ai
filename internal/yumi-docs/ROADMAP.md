# YUMI AI — Engineering Roadmap

Reviewed: 2026-10-28. "Done" means the specified milestone was observed, not that the entire product has been end-to-end tested.

## A. Fork and local development foundation — substantially done

- [x] Independent private GitHub source repository and initial commit.
- [x] Local Node 24 / pnpm environment and dependency installation.
- [x] Full initial application build and YUMI CLI startup.
- [x] Separate local YUMI config/state, token and Gateway port `18790`.
- [x] Running local Gateway connected to frontend in browser.
- [ ] Security review of inherited findings, plus diff-based future scan.
- [ ] Tests proving YUMI/OpenClaw coexistence and service separation.

## B. Custom YUMI customer UI — in progress

- [x] Initial browser/PWA name, temporary monogram and brand defaults.
- [x] Initial dark/light palette conversion and community promotion default-off.
- [x] Production frontend build passed after updates.
- [ ] Replace upstream release-channel selector and update controls.
- [ ] Validate YUMI update-block guarantees with regression tests.
- [ ] Replace remaining upstream visuals and outdated red colors.
- [ ] Final logo assets (SVG/PNG/ICO/touch icons), consistent accessibility.
- [ ] Sidebar, chat welcome, navigation, settings and onboarding redesign.
- [ ] Responsive mobile/desktop and light/dark visual testing.

## C. Product functionality and onboarding — pending

- [ ] AI provider/model setup and clear error states (`No models available` observed).
- [ ] Fresh-profile setup wizard and token handling.
- [ ] Integration/channel smoke tests and clear installation steps.

## D. Commercial account and licensing system — not started

- [ ] Separate YUMI control server and administrative dashboard.
- [ ] Registration/login and account recovery.
- [ ] License activation, expiration, renewal and device constraints.
- [ ] Revocation and server-side entitlement validation, with clearly defined offline grace.
- [ ] Audit logs, secure signing/session management, customer data policy.
- [ ] Cost controls for control server; direct-to-provider model traffic where appropriate.

## E. Customer releases — not started

- [ ] Document package manifest and exclude internal developer files.
- [ ] Windows installer tested on a clean machine.
- [ ] macOS installer tested on a clean machine.
- [ ] Safe coexistence with standard OpenClaw.
- [ ] YUMI-owned signed release channel, update/rollback process.
- [ ] Security audit, license notices, dependency/installer scanning.
- [ ] Support logs, backup/reset, and a customer-facing troubleshooting guide.

## No-go criteria for customer launch

No real customer release until Gateway/license security is reviewed, update paths cannot install unapproved upstream builds, required notices are included, secrets/internal docs are absent from binaries, installers are tested on clean Windows and macOS systems, and login/license/core AI features pass end-to-end tests.
