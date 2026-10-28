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
