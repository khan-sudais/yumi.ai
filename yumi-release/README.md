# YUMI AI release records

This folder keeps everything around the YUMI AI 1.0.0 release that is not the engine source itself.
The engine source (OpenClaw 2026.10.6 + YUMI changes + licence system) is the rest of this repository.

| Folder | What it is |
|---|---|
| `licence-project/` | Licence system project: `php-server/` (live on Hostinger: licence.yumiservices.com + admin.yumiservices.com), `server/` (Node edition / VPS backup), `client/` (licence module used in YUMI), `engine-patch/` (L2 patch kit + `rc4/rc4-build.sh` used to build RC4), `tests/`, `deploy/` |
| `docs/` | Handoff (full history, run index), licence admin plan, Hostinger setup guide, screenshots |
| `test-scripts/` | Windows test/publish blocks used for the release (R45B, P1B, R46, V2 live test, repack script) |
| `package-files/` | The YUMI-made files of the shipped npm package (package.json, yumi.mjs, shims, README, path shim) |
| `evidence/` | Test reports and manifests from the release folders (RC4 lock, R45B, npm release note, R46) |

Released: `yumi-ai@1.0.0` on npm (https://www.npmjs.com/package/yumi-ai). The exact package file is attached to the GitHub release `v1.0.0`.

Secrets are never stored here: the signing key, database login and admin login live only on the hosting (`yumi-private/`), and the backup key k2 secret is offline with the owner.
Note: `licence-project/client/src/yumi/licence/manager.ts` already contains the 1.0.1 wording fix for `licence deactivate` on a never-activated PC; the engine source in this repository is exactly what built 1.0.0.

## Branch yumi-1.1 (work in progress, not released)
`main` and `release/1.0.0` stay exactly as YUMI AI 1.0.0. Branch `yumi-1.1` holds the 1.1 work:
- engine: YUMI branding everywhere (dashboard, terminal, AI instructions), dashboard English + 简体中文 only,
  bilingual licence lock screen (applied with `licence-project/engine-patch/b1/apply-b1.py`);
- `pnpm-lock.yaml` added (it was missing on main because the source's .gitignore excludes it);
- licence server: offline until the paid-until date (`licence-project/php-server`, not uploaded to Hostinger yet);
- `website/`: the ai.yumiservices.com page; `docs/YUMI_AI_1.1_Plan.md`: the 1.1 plan.
