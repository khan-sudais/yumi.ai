# YUMI AI — Internal Developer Handbook

**Internal development reference — not intended for customer distribution.**

Repository: `https://github.com/khan-sudais/yumi.ai` (keep private)
Primary working branch: `main`
Documentation initiated: 2026-10-28

## Purpose

Keep our project history, file locations, architectural decisions, release checks, and future tasks in one place, so later changes and OpenClaw upstream merges are traceable.

## Reading order

1. `PROJECT_MAP.md` — Where the key functionality and development commands live.
2. `CHANGELOG.md` — Verified milestones and local changes pending commit.
3. `CUSTOMIZATION_REGISTRY.md` — YUMI-specific edits to protect during upstream merges.
4. `ROADMAP.md` — Remaining work and release acceptance criteria.
5. `PACKAGING.md` — How to prove internal files are excluded from customer packages.
6. `UPSTREAM_SYNC.md` — Safer procedure for bringing in upstream improvements.

## Privacy and distribution policy

- **Keep this source repository private.** Installer exclusion does not hide docs from users with repository access, nor from source archives or forks.
- **Do not ship `internal/yumi-docs/` in customer binaries, npm packages, application bundles, or installers.** See `PACKAGING.md` for required checks. Exclusion is not yet validated for any release artifact; no production installer has been built.
- Never store API keys, Gateway tokens, customer data, private signing keys, passwords, or secret scan values here.
- Maintain applicable open-source licensing and third-party notices in distributions.
- Do not include internal documentation in customer-facing UI or help content.

## Maintenance convention

At each meaningful change: update the code map (if paths changed), update the customization registry (if a new YUMI-only change exists), add a dated entry to the changelog, mark roadmap status, run the relevant checks, and commit all intended files together.

**Status note:** This handbook describes known work through 2026-10-28. It is not proof that security, installers, commercial licensing, or a complete UI redesign are finished.
