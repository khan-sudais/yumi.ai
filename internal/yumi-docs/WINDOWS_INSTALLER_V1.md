# YUMI AI - Windows Installer Version 1

Status: Implementation started; not customer-ready.
Initial checkpoint: 2026-10-29.

## Packaging technology

Use NSIS to generate a YUMI-branded Windows setup
executable after validating the complete application
payload.

Target: 64-bit Windows, per-user installation.

## Required payload

- Tested YUMI application distribution
- Compatible bundled Node.js runtime
- Production Control UI
- Required production dependencies
- Required plugin and runtime assets
- OpenClaw license and third-party notices
- YUMI launch and uninstall components

The npm package is a starting point, not necessarily a
self-contained customer runtime.

## Isolation

- Preserve OpenClaw's internal package and RPC names.
- Keep customer settings in the isolated YUMI state directory.
- Never alter the original OpenClaw Gateway scheduled task.
- Keep YUMI service identity independent.
- Do not bundle developer API keys or authentication data.

## Installation design

1. Validate OS and supported runtime architecture.
2. Check for an existing YUMI installation.
3. Install verified files into a per-user directory.
4. Configure isolated YUMI startup safely.
5. Provide Start Menu and uninstall entries.
6. Launch the bilingual onboarding dashboard.
7. Preserve user data during upgrades and uninstall
   unless the customer explicitly requests deletion.

## Release blockers

- Complete dependency payload verification
- Installer compiler installation and validation
- Clean Windows VM installation test
- First-run onboarding and model connection test
- Startup and recovery testing
- Safe upgrade, rollback and uninstall
- License and third-party notice audit
- Secret and internal-file scanning
- Windows code signing and reputation testing
- Testing coexistence with original OpenClaw

## Version 2

- Additional cosmetic refinements
- More language localization
- Optional advanced setup features
- Enhanced model-management presentation

Do not weaken or bypass upstream safety,
authentication or compatibility checks.

## Step 15.5 - Dependency Inventory

- npm package inventory contains 13,991 files.
- Package size is approximately 68.36 MiB.
- Unpacked size is approximately 205.92 MiB.
- Initial validation flagged 360 bundled dependency files.
- Internal YUMI documentation was excluded.
- No Git metadata or environment-file paths were detected.
- Preflight now validates bundled dependency paths against
  the explicit package.json bundledDependencies declaration.
- Unexpected dependencies remain blocked.
- Sensitive-path exclusion checks remain enabled.

This is a preliminary inventory check, not a complete
security audit or proof of a self-contained runtime.

Before building the Windows installer:

- Verify production dependency closure.
- Verify native modules and plugin assets.
- Audit file contents for secrets.
- Verify third-party license obligations.
- Test the packaged runtime outside the developer checkout.
- Verify Windows installation and uninstall isolation.
