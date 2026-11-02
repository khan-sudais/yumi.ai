# YUMI AI Windows - First-Run Development Milestone

Milestone: 16.10Y-S51
Status: DEVELOPMENT CANDIDATE - NOT PRODUCTION APPROVED

## Verified components

- S44: First-run bootstrap passed 5 isolated tests.
- S45: Integrated launcher syntax and ordering passed.
- S47: Six isolated launcher execution tests passed.
- S48: Profile-isolated launcher passed six mock tests.
- S49B: Corrected frontend and launcher installed in Sandbox.
- S49C-V: Real Gateway RPC and dashboard HTTP 200 passed.
- S50F: Direct TCP and frontend build identity passed.

## Behavior

- Explicit --profile yumi for Gateway and dashboard.
- Fresh YUMI configuration creation.
- Unique 32-byte random local Gateway token.
- Existing customer configuration preserved.
- Loopback Gateway on port 18790.
- Verified rebuilt Control UI tested separately.

## Remaining issues

- Newly opened Edge tab can initially fail to load.
- A hard refresh restores the UI; later normal refreshes work.
- Root cause of initial navigation remains unverified.
- Formal repeated-launch test S50G result not yet recorded.
- Windows ACL hardening and final release security pending.
- Ownership manifest and full installer need integration.
- Fresh-install, uninstall and rollback tests still required.

## Safety

- This folder contains source and test code only.
- No executable installer, runtime binaries or credentials.
- Do not run the self-test in this repository without
  arranging a disposable test directory: it creates test-data.
- Original 24 uncommitted project documents are not included
  in this milestone.
- This is not a customer release.
