# YUMI AI — Upstream OpenClaw Sync Procedure

## Principle

YUMI ships only YUMI-approved versions. Upstream improvements should enter through a reviewed source merge, never by allowing an installed YUMI client to run an OpenClaw self-update.

## Before attempting an upstream merge

1. Save all work with a Git commit; ensure private repo is backed up.
2. Record the current YUMI commit and the upstream source version/commit being considered.
3. Read `CUSTOMIZATION_REGISTRY.md`, `PROJECT_MAP.md`, and current known issues.
4. Work on a new branch, not directly on the production/release branch.
5. Verify the upstream tag, license files, dependency changes, and any release notes/security advisories.

## During the merge

1. Resolve conflicts file-by-file, especially launcher/profile, Windows service, update system, gateway protocol, branding, installer and auth code.
2. Do not mass-replace `openclaw` strings: internal API paths, package names, selectors, and protocols may require them.
3. Investigate any new update or auto-install action before enabling it.
4. Do not import upstream GitHub Actions automatically; review before enabling any workflow.
5. Keep internal documents and secrets out of customer artifacts.

## Validation before accepting merge

- [ ] Dependency lockfile integrity and install/build pass.
- [ ] YUMI CLI returns YUMI branding and uses isolated profile/state.
- [ ] YUMI and original OpenClaw can run without touching one another.
- [ ] Gateway update restrictions tested for blocked methods and CLI commands.
- [ ] UI looks correct in light/dark modes and required functionality works.
- [ ] Packaging exclusion and secret scan checks pass.
- [ ] Original licenses and third-party notices remain intact.
- [ ] Rollback plan for both source and customer releases exists.

## Post-merge documentation

Update `CHANGELOG.md` with source/target Git commit hashes, changed dependencies, tests run, regressions, and which YUMI customizations needed manual adjustment.
