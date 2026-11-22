# YUMI AI 1.0.0 — Engineering Handoff v2

**As of:** 22 November 2026 (v5.0 — **R50 (owner PC, Sandbox) 14/23**: PASS install from China mirror in 61 s on a clean PC, version, activation, gateway status, Feishu/WhatsApp built in, ClawHub search (@steipete/weather) + skill install, QQ + WeChat 2.4.10 add-ons, Tavily settings, AI cannot update, deactivate, cleanup; `yumi update` with the service running really updated (stop → install → verify → start, RESULT ok rc.3) and a broken rc.4 was put back. FAIL: every `yumi gateway call` to the background service got no answer (service log says ready after 53 s), so the dashboard "Update now" path and the "running again" checks could not run. Same call against a gateway started with the service settings works on Linux (ready 16 s). → **R50B** `YUMI-R50B-1.1-Service-Diagnose.ps1.txt` (no key): raw call answers (3 styles), port owner, task status, launcher script, config gateway section, ALL start-up phase lines, log warnings, then Update now + yumi update through the service. PowerShell parse check of R50B was not possible this time (download of the checker blocked); bracket balance checked; v4.9 — R50 Windows Sandbox test for 1.1 ready: `YUMI-R50-1.1-Sandbox-Test.ps1.txt` (also in yumi-release/test-scripts) + package `yumi-ai-1.1.0-rc.1.tgz` SHA256 `95105D0C8DA4B2E5C71C53E469BC8C980EB76F68AC6FD8F46E26B2F0641ED1F6` (sent in chat; the block looks for it in Downloads). It runs a local test registry (r50-registry.mjs: rc.1 = the file, rc.2/rc.3 = renumbered copies, rc.4 broken; other packages from the China mirror) and needs the TEST licence key (hidden prompt). Service now keeps YUMI_UPDATE_REGISTRIES (16b599c0). R50 block + its Sandbox script + M1B pass a PowerShell 7 parse check (0 errors). Status table + next plan: `YUMI_AI_1.1_Plan.md` section G; v4.8 — **1.1 update system built and proven on Linux** (yumi-1.1 cd0b33bc + 7831017f): admin Settings → "YUMI AI updates" (latest, minimum, notes EN/中文; server checks the version on npm and stores its fingerprint; signed `upd` in the licence signal, kept < 4096 for 1.0) in PHP + Node editions (tests PHP 33/33 incl. Apache mode, Node 49/49 — run the suites one at a time); YUMI reads it: banner + "Update now", "Update required" lock below the minimum only after an online check; `yumi update` (--check, --to, --yes) and dashboard "Update now" (yumi.update.run, only when YUMI runs as the background service); fastest registry that serves exactly the signed file; standalone helper (temp folder, env never on disk) stops YUMI, npm install -g, verifies, starts YUMI, rolls back on failure; version read from the installed package (service env has none); YUMI_UPDATE_REGISTRIES override. Upstream updater off in YUMI (no update-check owner, update.status answers nothing, OPENCLAW_NO_AUTO_UPDATE in yumi.mjs, remote model catalog off by default) → packaged yumi gateway made 0 outside connections in 100 s (before: telemetry.openclaw.ai). Proof: unit 11/11; end-to-end with real npm installs `yumi-release/test-scripts/yumi-update-e2e.sh` 11/11 (rc.1→rc.2 in 42 s, broken rc.3 rolled back, up-to-date) — it found and fixed the inherited YUMI_VERSION bug; dashboard screenshots EN/中文 in `yumi-release/evidence/1.1-update-screens/`. Package builder `yumi-release/build/yumi-package.sh <out> [version]` (base = published 1.0.0 file, fingerprint-checked; 1.1 = 59 MB packed / 186 MB unpacked, dashboard smaller with 2 languages). **Still to prove on Windows (Sandbox, release test):** dashboard "Update now" with the real background service (helper survives schtasks /End), Windows file locks, China mirror speed; the customer's 30 s `config-ready` wait (needs a Windows start-up trace). Known: npm 11.19 warns install-scripts (baileys, esbuild, koffi, protobufjs, @google/genai) — same as 1.0. Pre-existing test failures not from this work: host-env git test (container GIT_CONFIG_*), remote-refresh 2 tests, bash-tools exec tests (licence gate). Server upload (S1 + updates) to be zipped at 1.1 release; v4.7 — **China mirror: resolved, cause corrected.** M1B on the owner PC (21 Nov): npmmirror serves yumi-ai 1.0.0 with the same integrity as npmjs (npmmirror computes the served integrity from its stored tarball, so the file is byte-identical). The tiny wrong file came from the publish-day placeholder window (`0.0.0-stage` was latest for 16 min and the mirror copied it first), not from the size limit; the v4.6 size-limit theory was wrong for 1.0.0 (211 MB unpacked passes). China command is back to the fast `npm install -g yumi-ai@1.0.0 --registry=https://registry.npmmirror.com`; website zip `YUMI-AI-Site-2026-11-21c.zip` (SHA256 `c3a4b7a583359b2fc95857429ff52214496bcb3a090529c84b0374c4829d83b0`: pinned mirror command, long commands wrap, help h7 text) replaces 21 / 21b; 1.1 README pinned to `yumi-ai@1.1.0` on the mirror. **Release rule:** after each npm publish run M1B and only announce once the mirror serves the new version; keep the unpacked package under 256 MB (npmmirror skips larger versions unless allow-listed). The allow-list PR is not needed (fork branch `khan-sudais/unpkg-white-list:add-yumi-ai` kept, unused). The npmjs-tarball URL command stays as the fallback M1B prints if the mirror lags. 1.1 knowledge pack on yumi-1.1 (7aece812): `yumi-setup` skill, AGENTS template line, YUMI_AGENT_EXEC (AI-run commands never wait for keyboard answers); test notes: host-env git test fails only in this container (GIT_CONFIG_KEY_* stripped by the runner), bash-tools exec tests are blocked by the 1.0 licence gate by design, process/agents suites need `.github/workflows/plugin-npm-release.yml` (copy temporarily from `workflows-upstream-disabled`, then delete); v4.5 — GitHub connected; branch **yumi-1.1** pushed (3cf49a97) with B1 applied to the REAL 1.0.0 tree + pnpm-lock.yaml + records; main/release/1.0.0 untouched at 6d6c716; v4.4 — 1.1 B1 branding kit `yumi-licence/engine-patch/b1/` built + verified on the rehearsal engine (upstream 2026.10.6 + L2); owner skipped S1 upload (sets large offline hours per licence instead); waiting for GitHub connection to apply on the real tree; v4.3 — S1 server update built + tested (offline until paid-until date; `/home/user/YUMI-Server-Update-S1-2026-11-20.zip`, upload pending); 1.1.0 decisions taken; v4.2 — 1.1.0 plan drafted: `/home/user/YUMI_AI_1.1_Plan.md` (OpenClaw diagnosis per screen, branding pass, YUMI update system, channels/skills/search, macOS, language); v4.1 — customer page for ai.yumiservices.com built (single page, EN + 简体中文); v4.0 — **YUMI AI 1.0.0 RELEASED**: `yumi-ai@1.0.0` live on npm; R46 clean Windows install from npm + live activation PASS; GitHub private repo khan-sudais/yumi.ai main = 1.0.0 + tag v1.0.0 + release with the npm file) · **Replaces:** handoff of 15 Nov 2026 (its history is not repeated here)
**For:** any AI/developer continuing this work. Read sections 1–3 first.

---

## 1. Current status (one look)

| Area | Status |
|---|---|
| Patched Linux build (backend + dashboard) | ✅ R33 |
| Customer package `yumi-ai-1.0.0.tgz` | ✅ **RC1 locked**, ✅ **RC2 locked = current release package** (RC1 + 1 line) |
| Windows customer install (`npm install -g`), version, `.yumi` folder, config port | ✅ R35B |
| Real AI chat (Volcengine Ark) — CLI + dashboard | ✅ R35B |
| AI self-description (name YUMI AI, `yumi` commands, `.yumi` path) | ✅ R35B |
| Clean Windows PC (Sandbox), RC2: install (72 s with cache), version, service install ("YUMI AI Gateway", S4U, boot+logon), start, status (no `(invalid)`), restart, stop guard for scripts, `stop --force`, start again, service uninstall, npm uninstall | ✅ **R39C 11/11** |
| `yumi gateway stop` | ✅ interactive terminal: stops; scripts: refused by design unless `--force` (proven R39C) |
| Dashboard in Sandbox | HTTP 200 checked (not opened visually there); visual check done on user PC in R35B (dashboard content identical in RC1/RC2) |
| Branding test suite (AI questions + real skill install) | ✅ R40 found issues → fixed in **RC3** → ✅ **R41 8/8** (update/restart/stop/skills answers use `yumi`, no OpenClaw website, safety lock) |
| RC3 package (safe tier) | `...\YUMI-AI-1.0.0-RC3-CANDIDATE\yumi-ai-1.0.0.tgz` SHA256 `06CB32C324CCD50C57FC7E60427C8D3FF666D81ACDDEEABD802BA7FD113DFF22` = RC2 + 15 changed + 5 added files (proven); **locked** in `YUMI-AI-1.0.0-RC3-LOCKED` (2026-11-17 20:43) = **current best package** |
| Clean Windows PC (Sandbox), RC3 | ✅ **R42 12/12**: install, version, service install/start/restart/stop guard/`stop --force`/start/uninstall, npm uninstall, dashboard opened in Sandbox browser; **service runs `node_modules\yumi-ai\dist\index.js`, which loads the safety lock first** |
| npm name `yumi-ai` | free on the public npm registry (checked 17 Nov 2026) — reserve before public release |
| Licence system | ✅ **RC4 (with licence) passed clean-PC Sandbox 12/12 on 18 Nov.** ✅ **Hosting edition (PHP) + admin panel built and tested**: 25/25 (php built-in server + MySQL 8, MariaDB 10.11, Apache + shipped `.htaccess`), zero PHP warnings; Node edition 33/33 kept as VPS backup. Upload zip `YUMI-Server-Hosting-2026-11-17.zip` SHA256 `7857e8d4d5296e681c05740bc3622f4f140528d70eb3d7af933e295db14bc031`; project archive `YUMI-Licence-Project-2026-11-17.zip` SHA256 `5ab52712649e84387378d91c627c7f67aebce160ff9eec86fb587d62f9a12065`. ⏭ user does hPanel steps (guide), then L2 |
| Admin panel front end / payments | ⏸ later (user decision); server-side only, YUMI not affected |
| EXE installer | ⏸ later (user decision) |

**Next action:** ✅ RC4 locked (`...\YUMI-AI-1.0.0-RC4-LOCKED`, 9 files read-only + RC4-MANIFEST.txt) ✅ npm account with 2FA ✅ P1 ran: login OK, publish refused `EPRIVATE` (package.json had `"private": true` since R17) — nothing published → **P1B**: new folder `...\YUMI-AI-1.0.0-NPM-RELEASE` = locked RC4 with only the `"private"` line removed (Node script copies every tar entry byte-for-byte, re-verifies all entries; RC4 untouched), then login + publish that copy → P1 publish (temporary npm login file, removed + logged out after; integrity check vs locked tgz) → publish `yumi-ai@1.0.0` from the locked tgz → R46 = Sandbox install straight from npm like a customer → website page with install + buy + support. Later (1.0.1): `licence deactivate` wording on a never-activated PC; frozen lockfile; China reachability of licence.yumiservices.com.
**Important:** a version published without a licence check can never be blocked later (old copies keep working) — if blocking customers matters, ship the licence check in the first public version.

---

## 2. Rules of engagement (user preferences — mandatory)

- One step at a time; wait for the pasted result before the next step. No repeated audits.
- Each step = one complete block: PowerShell `& { ... }` **or** Ubuntu `bash <<'LABEL' ... LABEL` (run Ubuntu blocks after typing `wsl`).
- Numbered sections, preflight checks, safety gates, one consolidated output at the end.
- **Never overwrite**: every run writes to a new folder; refuse if the folder exists.
- **Never touch**: old working YUMI (`C:\Users\sudai\Desktop\yumi.ai`, `C:\Users\sudai\.openclaw-yumi`, port 18790, its startup item), original OpenClaw (task `\OpenClaw Gateway`, `C:\Users\sudai\.openclaw`, port 18789), real global npm, Windows security settings.
- Secrets (API keys, tokens) only via hidden prompt, memory/child-process only, redacted from all output.
- No EXE work now. Do not claim "release ready" before licence work is decided.
- Markdown gotcha: never put triple backticks inside a code block given to the user (breaks copy). Never call `powershell.exe` inside a bash heredoc (it swallows the rest of the script).

---

## 3. Key locations and checksums

### Windows (user PC: Windows 11 Pro, Smart App Control ON, Sandbox enabled)
| Item | Path / value |
|---|---|
| Release root | `D:\Downloads\YUMI-AI-Release\release-candidates\` |
| **RC1 package** | `...\YUMI-AI-1.0.0-R34-FIX5-PACKAGE\yumi-ai-1.0.0.tgz` SHA256 `8CACBC4F1DE927A46A6B34598771CB10185C43AD304355958F61ADF8286BAA46` (72 MB, 14,545 files) |
| **RC2 package** | `...\YUMI-AI-1.0.0-RC2-CANDIDATE\yumi-ai-1.0.0.tgz` SHA256 `DE9A0CFE35B0703C6801B8A222E262773D6A826252068F0CC68349D245CAFDE4` |
| RC1 lock folder | `...\YUMI-AI-1.0.0-RC1-LOCKED\` (read-only + `RC1-MANIFEST.txt`) — present |
| **RC2 lock folder (release package)** | `...\YUMI-AI-1.0.0-RC2-LOCKED\` (read-only: package, checksum, patches, all evidence logs, `RC2-MANIFEST.txt`), locked 2026-11-17 19:07 |
| Patches | `...\YUMI-AI-1.0.0-R33-REPORT\yumi-r33-backend.patch`; `...\RC2-CANDIDATE\rc2-dist.patch`, `rc2-source-change.txt` |
| Node 24 (Windows) | `C:\Users\sudai\Tools\node-v24.22.1-win-x64\` (npm 11.19.1 inside) |
| Old YUMI (protect) | repo `C:\Users\sudai\Desktop\yumi.ai`; profile `C:\Users\sudai\.openclaw-yumi` (config SHA256 `319F8376...1EEE`); original UI index SHA256 `475B7AAF...BA68`; startup item `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\YUMI AI Gateway.vbs` → `.openclaw-yumi\gateway.cmd` (created 2026-10-29) |
| OpenClaw (protect) | task `\OpenClaw Gateway` → `C:\Users\sudai\.openclaw\gateway.cmd`; task XML SHA256 `db0375a011dd9bc48e58f1997586e0dfe953c020f9838a0d2a1f8ec10350af37` |

### WSL Ubuntu 26.04 (user `sudais`)
| Item | Path / value |
|---|---|
| Toolchain | `~/yumi-build/toolchain/node-v24.22.1-linux-x64`, pnpm 12.15.0 `~/yumi-build/toolchain/pnpm/node_modules/.bin/pnpm`, store `~/yumi-build/pnpm-store` |
| Proven unpatched build (fallback) | `~/yumi-build/YUMI-AI-1.0.0-R24-Linux/source` — backend `9bb3225c...0cfa`, UI `c44d825d...0169` |
| **Current patched build** | `~/yumi-build/YUMI-AI-1.0.0-R33-Linux/source` — git `ff20c7a5a14f...` + 14 YUMI UI mods + R33 patch; backend `0ff36c5b8482b4e9142967f98c7b5a1a0a8b391fcd73770b3ef80ac579d716b1`, UI `dfe450953f150326b1373a12f15dba14c5c085b71edb901151ca8b7757b9b2a8` |
| Package stages | RC1: `~/yumi-build/YUMI-AI-1.0.0-R34-FIX5-Pack/stage`; RC2: `~/yumi-build/YUMI-AI-1.0.0-RC2-Pack/stage` |
| Build commands | `pnpm run build` (~4 min) then `pnpm run ui:build`; deps: `pnpm install --frozen-lockfile --prefer-offline --ignore-scripts --store-dir ~/yumi-build/pnpm-store` |

Do not delete R24, R33 or the two stage folders.

---

### Licence server (VPS)
| Item | Value |
|---|---|
| Live status (18 Nov) | ✅ setup completed at admin.yumiservices.com (2-step login on); `https://licence.yumiservices.com/v1/health` → `{"ok":true}`; private folder `/home/u691846333/yumi-private`; **k1 public = `lnSpbh6AvmizV7RRYwJA3F6w1o06y490f82Rbd4iWrE`** (**confirmed by V2 step 2**); **k2 public = `v6Y_HLWTAn-nLGEKcwwc7zHv49cZegq3nGszWCb0rPk`** (backup; secret file + `yumi-private` backup saved offline by the user 18 Nov); both now in `client/src/yumi/licence/config.ts` |
| Chosen host | **Hostinger web hosting (hPanel)**, domain yumiservices.com, folders `public_html/admin` + `public_html/licence` (same zip in both), secrets in `yumi-private` above `public_html` |
| Backup host | Hostinger VPS 179.197.243.56, Ubuntu 26.04.1 LTS (Node edition script ready, not used) |
| Licence API | `https://licence.yumiservices.com/v1/…` (PHP, `index.php` front controller + `.htaccess`) |
| Admin panel | `https://admin.yumiservices.com` (answers only on this host; password + TOTP) |
| On the hosting | `yumi-private/config.php` (DB login), `yumi-private/keys/k1.secret` (signing key), `k2.public.txt` after backup-key download, `logs/php-error.log` |
| Support text | `Email: Robert.ho@foxmail.com` |

## 4. What is inside the package (RC1/RC2)

- `package.json`: based on the proven R17 file. `name: yumi-ai`, `version: 1.0.0`, `bin: {"yumi": "yumi.mjs"}`, license MIT, upstream repository/homepage/bugs removed. Dependencies = source dependencies (66) with `@openclaw/ai: 2026.10.6`. `bundleDependencies: ["chrome-devtools-mcp", "@openclaw/ai"]`. Install scripts unchanged from upstream.
- `files`: upstream list **minus the 34 provider exclusions** → 101 extensions (67 upstream-shipped + 34 provider plugins: volcengine, byteplus, deepseek, qwen, moonshot, kimi-coding, zai, mistral, groq, tencent, xiaomi, stepfun, …). Not bundled (install on demand via ClawHub/npm): amazon-bedrock, amazon-bedrock-mantle, anthropic-vertex, codex, llama-cpp, and the chat channels (WhatsApp, Discord, …).
- **Bundled `@openclaw/ai`**: R17 metadata + R33 `packages/ai/dist` (123 files), with `"dependencies": {}` (original list saved as `yumiHostProvidedDependencies`; all 6 are already root dependencies with identical versions). Required: with a dependency list, npm global installs leave ~143 empty folders.
- `chrome-devtools-mcp` 1.10.1 (no dependencies), copied from R17.
- Starter templates (`docs/reference/templates`, non-`.dev`): `openclaw <command>` → `yumi <command>`, "OpenClaw plugins" → "YUMI AI plugins". The two intended honesty lines in AGENTS.md stay ("do not introduce as OpenClaw…", "built using the open-source OpenClaw framework").
- YUMI `README.md` / `CHANGELOG.md`; `LICENSE` (MIT) and `THIRD_PARTY_NOTICES.md` kept unchanged (licence obligation).
- Packed with `npm pack --ignore-scripts` (so no `dist/postinstall-inventory.json`; harmless for npm installs).

---

## 5. Source changes (R33 patch) and RC2 change

| # | File | Change |
|---|---|---|
| 1 | `src/infra/openclaw-root.ts` | package-root search accepts `yumi-ai` (fixed "Missing workspace template: AGENTS.md ()") |
| 2 | `src/cli/command-format.ts` | YUMI mode: hints print `yumi …`, no `--profile yumi` |
| 3 | `src/cli/failure-output.ts` | connection errors say "YUMI AI" |
| 4 | `src/cli/banner.ts` | `YUMI AI <YUMI_VERSION> (engine 2026.10.6) - Your AI, your way.`; plain dash; ✨; no lobster art |
| 5 | `src/config/paths.ts` | profile `yumi` default port 18790 (config port wins) |
| 6 | `openclaw.mjs` | `--version` fast path shows YUMI version + engine |
| 7 | `yumi.mjs` | new launcher (see §6) |
| 8 | `src/cli/profile-utils.ts` | profile `yumi` → data folder `~/.yumi` |
| RC2 | `dist/status-CP5tLXlw.mjs` (compiled) | `(invalid)` shown only when `valid === false`. **Apply the source equivalent (`src/cli/daemon-cli/status.print.ts`, see `rc2-source-change.txt`) before any future rebuild.** |

**Never patch `src/version.ts`**: the engine version must stay 2026.10.6 (plugin compatibility checks). Customer-facing 1.0.0 is display only (`YUMI_VERSION`).

---

## 6. Runtime behaviour (facts proven in tests)

- `yumi.mjs` sets `YUMI_CLI=1`, `OPENCLAW_PROFILE=yumi`; data folder `~/.yumi` (override `YUMI_STATE_DIR`); config `~/.yumi/openclaw.json` (override `YUMI_CONFIG_PATH`); never inherits OpenClaw's folder/port env. Port: `YUMI_GATEWAY_PORT` > config `gateway.port` > 18790. When started as a service (`OPENCLAW_SERVICE_MARKER`), keeps the service-provided env. Sets `YUMI_VERSION` from its own `package.json` when the name is `yumi-ai`.
- Background service: Windows Scheduled Task **"YUMI AI Gateway"** (S4U, boot + logon, launcher `~/.yumi/gateway.cmd`). OpenClaw uses "OpenClaw Gateway" — no clash.
- Safety guards (keep): install refuses to replace a service definition it did not create (`SERVICE_DEFINITION_UNKNOWN`); `gateway stop` and forced `gateway run` refuse from non-interactive shells unless `--force` (`isTerminalInteractive = stdin.isTTY && stdout.isTTY`).
- On the user's PC the **old YUMI owns the service name** (startup item, see §3) → new YUMI service install is refused there until a guided migration. Customers' PCs are not affected.
- `gateway status` may read the old YUMI's state database on the user's PC (touches `openclaw.sqlite-shm` only; no data change).
- Provider keys for tests: env `VOLCANO_ENGINE_API_KEY`; model `volcengine-plan/ark-code-latest`.
- ClawHub (`clawhub.ai`) kept ON for skills/plugins (user decision); may be slow from China.

---

## 7. Open items (priority order)

1. ~~R39C~~ done (11/11).
2. ~~Lock RC2~~ done (`YUMI-AI-1.0.0-RC2-LOCKED`). Any further change = new RC3 with the same tests.
3. **R40 branding results** (RC2): OK — name answer, honest "built on OpenClaw", config path, `yumi skills install`, real skill install from ClawHub works. **Wrong** — AI says `openclaw update --yes` and `openclaw gateway restart/stop`, points to docs.openclaw.ai; help pages contain `openclaw` examples + "Docs: docs.openclaw.ai" links; dashboard scan: mostly non-English locale strings + internal names (user saw nothing visible). **Correction (R41):** the user's PC has no `openclaw` command on PATH (OpenClaw starts from its own task file), so the `openclaw skills verify` the AI ran in R40 was YUMI's own engine, not the user's OpenClaw. The RC3 safety lock is still kept as prevention for customer PCs where OpenClaw is installed globally.
   **User decisions (17 Nov):** keep the AI model's own name (no YUMI persona); no website yet → AI must say so and never point to OpenClaw docs; add China npm-mirror tip to README; RC3 = safe tier only.
   **RC3 (safe tier, no rebuild):** (a) safety shim `yumi-shims/` (`openclaw`/`yumi` → this YUMI install) put first on PATH by `yumi.mjs` and by `dist/yumi-path-shim.mjs` imported first in `dist/index.js` (covers the background service); (b) "YUMI AI facts" section appended to starter `AGENTS.md` (yumi commands, update = `npm install -g yumi-ai@latest`, never run/recommend `openclaw`, no website); (c) `openclaw <cmd>` → `yumi <cmd>` in packaged `skills/` + `custodian-skills/` markdown; (d) README China mirror line; (e) `package.json` files += `yumi-shims/`.
   **RC4 later (rebuild):** help texts/Docs links, 2 guard messages, English dashboard strings, `docs/` command text.
4. Optional text polish (1-file proof method like RC2): the 2 guard messages still say `openclaw gateway run --dev` (`src/cli/terminal-interactivity.ts`); README tip for a China npm mirror (Sandbox install took 19 min without cache).
5. Deferred: rename config file to `yumi.json` (skip for 1.0.0); frozen dependency lockfile (`npm-shrinkwrap.json`); postinstall inventory.
6. User PC migration from old YUMI to the package (export data, remove old startup item, install) — only with explicit consent, later.
7. Licence: L1-D deploy (needs VPS facts) → L2 → L3; admin panel + payments later (§9).
8. **China mirror (21 Nov):** resolved (see v4.7). For every new version: publish, run M1B, announce only when the mirror serves it; keep unpacked size < 256 MB or request `allowLargePackages` (fork branch ready: `khan-sudais/unpkg-white-list:add-yumi-ai`).

---

## 8. Lessons learned (do not repeat these mistakes)

- Check exactly what a result means before concluding (e.g. "file missing *before* the script ran" ≠ "script deleted it"; case-insensitive matches; top-level-only greps on nested `dist`).
- Rebuilds rename hashed chunk files; compare by content/role, not by name.
- npm **global** layout differs from local: test customer installs with `npm install -g` (private `--prefix` for isolation).
- `bundleDependencies` + a bundled package that declares dependencies → empty folders in global installs.
- Isolated Windows tests: launch with `ProcessStartInfo` and explicit env (USERPROFILE/HOME/APPDATA/LOCALAPPDATA/TEMP), remove inherited `OPENCLAW_*`/`YUMI_*`, use non-default ports (19930+), stop only processes whose command line contains the run folder.
- PowerShell 5.1: `$array -ne $null` filters instead of testing; don't name variables `$matches`/`$pid`; native stderr + `ErrorActionPreference=Stop` throws.
- Windows Sandbox: the `LogonCommand` runs **hidden** — never start the test manually; watch progress from the host.
- Background-service tests cannot run in a fake isolated profile (identity check) — use Sandbox or another PC.

---

## 9. Licence system (design + status: `YUMI_AI_Licence_Admin_Plan.md` v2.1; user steps: `YUMI_Hostinger_Setup_Guide.md`)

- **Decided 17 Nov:** user prefers hPanel → **hosting edition (PHP 8.1+, sodium, PDO MySQL)** in `php-server/` = `index.php` + `.htaccess` + `app/` (bootstrap, crypto, db, status, api, setup, admin, web, schema.sql) + `assets/` (css, js, vendored MIT `qrcode.js`). Same zip in both subdomain folders; the app finds `yumi-private` by searching upward; admin answers only on the host where setup ran; API on any host. No triggers (shared hosting forbids them): audit written by the app; rate limits in table `rate_limits`; named lock `GET_LOCK` per licence for activation.
- **Protocol v1 identical** to the Node edition (verified: the same YUMI client module passes against both). Node edition (`server/`, `deploy/setup-vps.sh`) = VPS backup plan.
- **Tests:** `tests/php-e2e.test.mjs` (setup incl. wrong DB password, 2-step, private folder perms, re-run blocked; admin on licence host = 404; login + TOTP replay; CSRF; create licence + key once; activation/device limit/re-activation; suspend/block/allow with reasons; paid-until offline; plan switches; remove/restore; copy detection; tampering; deactivate; new key; settings/reasons reach YUMI; backup key once and secret not stored; audit; API hardening; brute force; admin lockout; no PHP warnings). Run modes: default (php -S, MySQL 8), `TEST_DB_SOCKET=<mariadb sock>`, `PHP_E2E_APACHE=1`. `tests/e2e.test.mjs` = Node edition 33 tests.
- **Engine hook points (unchanged):** AI guard = trusted tool policy in `src/agents/agent-tools.before-tool-call.policy.ts`; gates in L2: gateway start, chat/agent admission, channel start, automation runner, skill/plugin install.
- **L2 build notes:** copy `client/src/yumi/licence/` → engine `src/yumi/licence/`; `config.ts` = `https://licence.yumiservices.com` + k1 (live) + k2 (offline backup) public keys from admin → Settings; keep RC2 `status.print.ts` change; YUMI facts line: licence files/install folder off-limits.


### L2 engine patch (18 Nov) — `engine-patch/` in the project / L2 kit
- **apply-l2.py**: verifies every anchor exactly once before changing anything; refuses a tree that is already patched; skips a change already present (RC2 fix). Copies `src/yumi/licence/*` (real URL + k1 + k2) + 3 glue files, then 23 edits + 4 imports:
  1. `src/agents/harness/before-agent-run.ts` — every agent run (embedded + CLI runners) → `yumiLicenceAgentRunBlock(context)` (feature by trigger/channel: cron/heartbeat → automations; non-webchat channel → channels; else chat).
  2. `src/agents/provider-transport-fetch.ts` — every model HTTP request → `yumiLicenceAssertModelCall()` (backstop for all AI).
  3. `src/auto-reply/reply/dispatch-from-config.choose-route.ts` — inbound channel messages taken over silently when locked / channels off (webchat not silenced; it gets the visible run-gate message).
  4. `src/plugins/install-security-scan.runtime.ts` — skill/plugin installs blocked when locked / skills off.
  5. `src/agents/agent-tools.before-tool-call.policy.ts` — first step of every tool call: licence dir blocked for all tools, program folder blocked for non-read tools, everything blocked when locked (no approval can override).
  6. `src/gateway/server.ts` — `startYumiLicence(log)` (check-ins + log lines).
  7. Dashboard methods `yumi.licence.status|check` (operator.read) and `yumi.licence.activate` (operator.admin) in `core-descriptors.ts` + family `yumi-licence` in `core-handlers.ts`.
  8. CLI: `yumi activate <key>`, `yumi licence [status|check|deactivate --yes] [--json]` (descriptors + registry; no `license` alias — the registry drops entries with undeclared names).
  9. Dashboard: `ui/src/components/yumi-licence-gate.ts` (lock screen / banners / key box), lazy-loaded from `ui/src/app/app-host.ts` (start-up JS stays under its budget: 364.0 KiB vs 364.7 KiB limit).
  10. RC2 fix in source (`status.print.ts`).
  11–13. Branding: `formatDocsHelp` empty, `formatHelpExamples` → `yumi`, `formatDocsLink` → "yumi --help" (packages/terminal-core), guard messages → `yumi gateway run --dev`, Usage line `yumi`, and `scripts/write-cli-startup-metadata.ts` passes `YUMI_CLI` so pre-rendered help is YUMI mode (**build must run with `YUMI_CLI=1 YUMI_VERSION=1.0.0`**).
- **Tested in Claude's workspace (tag v2026.10.6 + patch)**: tsgo core + ui 0 errors; engine tests 182 (gateway methods, incl. handler-parity) + 646 (CLI) + 1163 (agent harness, tool policy, install scan, provider fetch, dispatch; gates set to allow) + 27/28/10 (run-main, metadata script) all pass; gate unit tests 12/12; licence suites 33/33 (Node) + 25/25 (PHP); **real built engine E2E with test key + local licence server + fake model: CLI 10/10** (not activated → blocked, no model call; activate; AI answers; suspend → blocked with reason before any model call; allow; AI `read` of licence file → "licence files are protected"; help branding) **+ gateway/dashboard in Chromium 9/9** (status method, lock screen with reason + support, Check again unlocks, deactivate → key box → activate from dashboard).
- Not testable here: the user's 14 UI mods + R33 patch (anchors are checked by the script and it stops cleanly if one differs).
- **rc4-build.sh rehearsed end to end** in a mock `~/yumi-build` (tag source as R33, realistic RC3 stage): preflight → copy → install → patch → `YUMI_CLI=1` build → stage (shim re-inserted at line 2, @openclaw/ai dist 124 files, AGENTS facts, README) → pack (61 MB) → **customer-style `npm install -g --prefix` of the tgz + smoke** (not activated, help lists commands, no docs links, `Usage: yumi`) → copy to Windows folder → COMPLETE. Expected mock-only warnings: R33 marker, version line.
- Project archive: `YUMI-Licence-Project-2026-11-18.zip` SHA256 `8841d338b9f96c8198098b531298490eade1b9373a7a2d7743034d23c599a250` (servers, client, tests, engine-patch, docs).

---

## 10. Run index (evidence folders; one line each)

| Run | Outcome |
|---|---|
| R26-FIX4 | Windows-safe transfer via `npm pack` rules |
| R27 | new build runs on Windows (health/ready/dashboard) |
| R29 | provider classification (34 Tier-A bundled) |
| R30 → R30-FIX4 | 56 providers load; root causes: launcher forced port 18790; package name `yumi-ai` broke templates; chat proven with name workaround |
| R31–R33 | source review → R33 patched build (8 changes) |
| R34 → R34-FIX5 | package build; fixes: `@openclaw/ai` rebuilt dist; global-install empty folders → **RC1** |
| R35B | Windows customer install + real chat + branding answers: PASS |
| R36 | service install refused on user PC (old YUMI owns the name) — safety OK |
| RC2 | 1-line status label fix, proven single-file diff |
| R39B | clean Sandbox lifecycle 9/10 (stop guard by design) |
| R39C | clean Sandbox, RC2: **11/11 PASS** (incl. stop guard + `stop --force`); evidence `...\YUMI-AI-1.0.0-R39C-SANDBOX\results\report.log` |
| RC2 lock | `YUMI-AI-1.0.0-RC2-LOCKED` created 2026-11-17 19:07 |
| R40 | branding suite on RC2 (isolated, Ark key): findings in §7.3; evidence `...\YUMI-AI-1.0.0-R40-BRANDING\report.log` |
| RC3 build | safe tier on RC2: shim + YUMI facts + skill texts + README tip; Linux: shim redirects a fake "real OpenClaw" to YUMI, gateway OK; evidence `...\RC3-CANDIDATE\report.log`, `rc3-changes.diff` |
| R41 | RC3 on user PC (isolated, Ark key): **8/8 PASS** — safety lock via cmd + PowerShell, Q4/Q6/Q7/Q8/Q9 correct, YUMI facts seeded; evidence `...\YUMI-AI-1.0.0-R41-RC3-AI\report.log` |
| yumi-1.1 branch | GitHub connected (claude.ai session, repo attached with push). Clone `/home/user/yumi.ai` (shallow). Branch `yumi-1.1` from main 6d6c716 → commit **3cf49a97** pushed: B1 applied (4 new files, 1 replaced, 1 json, 29 edits, 3 imports — dashboard observer now lazy-loaded `ui/src/yumi/brand-observer.ts` so start-up JS = 372892 B vs limit 373454 B; footer changed at source in `sidebar-build-chip-format.ts` → "YUMI AI · engine 2026.10.6"). **pnpm-lock.yaml was missing on main** (source .gitignore line 10 ignores it) → official v2026.10.6 lockfile added with `git add -f` (frozen install passes). Real-tree checks: build OK (7m18s), terminal "YUMI AI 1.1.0 (engine 2026.10.6) - Your AI, your way." 0 upstream name; 9 pages × zh-CN/en 0 upstream name, 0 outside links, 0 page errors; Ask YUMI AI / MCP / Talk / Devices / footer verified; lock screen 中文. Records updated in yumi-release (licence-project incl. b1 kit + S1, docs, website without the Node MSI). Build env here: node 24.22.1 + pnpm 12.15.0 from `/tmp/claude-0/rehearsal/home/yumi-build/toolchain`, store `/tmp/claude-0/engine/pnpm-store`. |
| B1 (1.1 branding kit) | `engine-patch/b1/apply-b1.py` + `b1_backend.py` + `files/` (README.txt): 3 new files, 1 json, 29 edits, 4 imports. Dashboard: en + zh-CN only; DOM display filter + t() filter (`ui/src/yumi/brand.ts`); AI identity/persona/reviewers/voice; model-request filter in `provider-transport-fetch` (`src/yumi/brand-text.ts`, tool ids untouched, "open-source OpenClaw" kept); terminal: early TTY filter (first import of entry.ts), YUMI sparkle + wordmark, fixed tagline, OSC window title, no WSL2 tip, no update-init warning; voice wake defaults yumi/hey yumi + migration. Rehearsal tree (`/tmp/claude-0/rehearsal/.../YUMI-AI-1.0.0-R44-RC4/source`, upstream tag fe06181dc5 + L2, local commit 4e8e9101ee) builds; browser check zh-CN + en on chat, custodian, MCP, devices, talk, appearance, plugins, skills, models: 0 OpenClaw (after client-id + ANSI-colour fixes: terminal 0, all 9 pages 0 in zh-CN and en), 0 outside links, 0 page errors. Filter unit tests 9/9. Verified texts: Ask YUMI AI title "YUMI AI" + box "给 YUMI AI 发消息…"; Talk wake words "yumi / hey yumi"; Devices "YUMI AI dashboard"; MCP "…tools to YUMI AI" + `yumi mcp status --verbose|doctor --probe|login <name>|reload`; footer "YUMI AI · engine 2026.10.6"; terminal "YUMI AI 2026.10.6 — Your AI, your way." + sparkle/wordmark, title "YUMI AI gateway". Lock screen now bilingual (B1 replaces `ui/src/components/yumi-licence-gate.ts` only if it is an unchanged 1.0 version, sha256 653b6de0… or formatted b507c821…; L2 kit copy updated too): verified "激活 YUMI AI / 请输入授权码，开始使用 YUMI AI。/ 重新检查 / 授权码 / 激活"; standard server reason texts translated, owner-typed texts shown as written. Still open: build-time brand guard scan (goes into the 1.1 build script). Real tree `ff20c7a` is NOT public (fetch "not our ref") → needs the owner's GitHub repo khan-sudais/yumi.ai (connect at claude.ai/connect-github). |
| S1 (server, offline rule) | `php-server/app/status.php` + `admin.php`: active licence with paid-until later than now+grace → `offline_until = paid_until` (setting `offline_until_paid`, default on when missing; Settings tick box); no end date → licence hours. Node edition same (`server/src/status.mjs`, `admin-lib.mjs`, `admin.mjs`). Tests: PHP e2e **26/26** (built-in server) and **26/26 through Apache + .htaccess**; Node e2e + gates **46/46** (old 72-h test now runs with the setting off + new paid-period test). Upload kit `/home/user/YUMI-Server-Update-S1-2026-11-20.zip` (SHA256 8f854bb3…4ce9d60; status.php 57b6d9bf…; admin.php eae536ac…) → replace in `public_html/licence/app/` and `public_html/yumi-admin/app/`. No DB change; 1.0.0 clients get it at next check-in. |
| WEB1 (customer page) | `/home/user/yumi-ai-site/` → zip `/home/user/YUMI-AI-Site-2026-11-18.zip` (upload to the folder of subdomain **ai.yumiservices.com**, e.g. `public_html/ai`, or `public_html/yumi-ai-site` if `ai` exists). Static: index.html + assets/style.css + assets/app.js + self-hosted fonts (Inter, JetBrains Mono, OFL) + favicon + .htaccess (HTTPS redirect, CSP self-only, no listing) + downloads/node-v24.22.1-x64.msi (official, SHA256 3bda4baf…8981b01 matches nodejs.org SHASUMS256) + SHA256SUMS.txt. Language: ?lang= → saved choice → browser language (zh* → 简体中文, else English); HTML default Chinese. Content: 4 steps (Node.js 24 → install with China-mirror/global tabs → activate with key box that builds the command, key never sent → `yumi onboard` + `yumi dashboard`), command cheat sheet (click to copy), 6 help items, support email copy. Uses Command Prompt (PowerShell blocks npm.ps1 by default). No OpenClaw mention, no outside links/requests. Playwright: 47/47 PASS (zh/en, desktop/phone, dark, copy, key, region memory, CSP, no outside requests). Design: modern indigo/violet; yumiservices.com could not be opened from Claude's environment — match colours/fonts when the owner sends screenshots. |
| R46 (final) | npm download eventually completed: **1 install from npmjs on clean Windows PASS (3573 s — slow overseas download on this network)**, 2 version `YUMI AI 1.0.0 (engine 2026.10.6)` PASS, 3 Activate PASS, 4 activation on licence.yumiservices.com PASS (Standard, 1 computer, paid until 18 Dec 2026). Sandbox log afterwards: **5 gateway + dashboard licence status active PASS, 6 gateway licence log line PASS** (6/6 run checks PASS); 7-10 never ran (Sandbox closed while waiting for the admin step), so the TEST licence seat stayed in use by the gone Sandbox → **freed by the owner in the admin panel (R46 Sandbox computer = removed / device_removed; R45B Sandbox = deactivated; 0 in use)**. No key file left. Package content = RC4 (R45B 12/12 incl. gateway, dashboard, lock screen, suspend/on, deactivate). R46B not needed for release; optional later to time the China-mirror path. |
| G1B (GitHub) | **DONE**. Old main = `ff20c7a5a14f` (= the upstream OpenClaw commit the R33 source is based on) kept as `backup/main-before-1.0.0`; new `main` = `6d6c716b6671` on top (53 178 files, 750 MB tree, only 3.6 MB new objects pushed), branch `release/1.0.0`, tag `v1.0.0`, release https://github.com/khan-sudais/yumi.ai/releases/tag/v1.0.0 with `yumi-ai-1.0.0.tgz` (72 MB) + NPM-RELEASE-NOTE.txt. CRLF warnings: repo .gitattributes normalises text files (records only; exact bytes are in the release asset). Local record `~/yumi-build/YUMI-AI-1.0.0-GITHUB-20261118-224815`. |
| R46 result + diagnosis | Sandbox npm log: dependency tree resolved, then stuck at "Extracting by manifest" for yumi-ai. Linux comparison (same npm 11.19.1, empty cache): next step is the **75 MB yumi-ai tarball download** (6 s there); whole `npm install -g yumi-ai` from npmjs = **31 s, exit 0, `YUMI AI 1.0.0 (engine 2026.10.6)`, "Activate YUMI AI"**. So the package is fine; on the user's network the 75 MB download from registry.npmjs.org stalled at 0 bytes from 21:46 and npm never timed out. Same network family as G1: WSL git → github.com `GnuTLS recv error (-110)` while api.github.com worked. npm 11.19 note: prints "install scripts not yet covered by allowScripts" (yumi-ai, esbuild, koffi, protobufjs, @google/genai) but still RUNS them (only explicit deny skips); **npm 12 may block them → 1.0.1/website: document `--allow-scripts=yumi-ai,esbuild,koffi,protobufjs,@google/genai` or pin npm 11**. |
| R46B / G1B (prepared) | R46B: host checks npmjs + npmmirror serve the release copy (asks mirror to sync if missing), Sandbox installs mirror first then npmjs, progress line every minute, watchdog stops a try after 6 min without progress, host waits 120 min. G1B: git retries x10 (HTTP/1.1, low-speed abort 60 s), curl retries; includes R46B evidence. Files `/home/user/YUMI-R46B-npm-Sandbox-Test.ps1.txt`, `/home/user/YUMI-G1B-GitHub-Upload.sh.txt`. |
| G1 (GitHub, prepared) | WSL block `/home/user/YUMI-G1-GitHub-Upload.sh.txt`: private repo **khan-sudais/yumi.ai**; fine-grained token (hidden prompt, memory only, askpass file deleted). Builds tree = RC4 source (`git ls-files -co --exclude-standard`, no node_modules/dist) + `yumi-release/` (records zip `YUMI-Repo-Records-2026-11-18.zip` SHA256 13109424e8f176f94cba65b743938e8872d51ade9d115d76ec75a09c0b306ef6: licence project, docs, test scripts; + stage package-files; + Windows evidence without tgz/key.txt; + `yumi-changes-vs-openclaw.diff`). Secret scan on YUMI-made files, >95 MB check. Pushes (no force): `backup/main-before-1.0.0` = old main, `main` = new commit on top, `release/1.0.0`, tag `v1.0.0`; GitHub release v1.0.0 with `yumi-ai-1.0.0.tgz` + note. Tested here vs mock remote/API: normal, tag-exists stop, secret stop, empty repo. |
| R46 (npm Sandbox) | started 21:42 local; npm served 1.0.0 as latest with release-copy integrity (confirmed). Clean install (no cache) at 22:08 still running: cache flat at 131 MB, 1 node process, yumi-ai not unpacked → diagnosing with npm log tail. |
| P1B (npm publish) | release copy `...\YUMI-AI-1.0.0-NPM-RELEASE\yumi-ai-1.0.0.tgz` made + verified (only the private line removed, read-only, NPM-RELEASE-NOTE.txt). Login + web 2FA, `npm publish` → **`+ yumi-ai@1.0.0`**, "being processed". Registry at 12:28 UTC still shows only npm's staged-publishing placeholder `0.0.0-stage` (created 12:14:34 UTC by account `yumiservices`) as latest. Normal async processing (reports: 3–20 min). Note: npm shows the account e-mail publicly in package metadata. Next: R46 waits until npm serves 1.0.0 as latest with the release copy's sha512, then runs the Sandbox test with `npm install -g yumi-ai` (no package file, no cache). Block saved `/home/user/YUMI-R46-npm-Sandbox-Test.ps1.txt` |
| P1 (npm publish) | login via browser OK; `npm publish` of the locked RC4 tgz refused **`EPRIVATE`** (`"private": true` in package.json, carried from R17). Nothing published; temporary npm login removed. Fix = P1B release copy (`YUMI-AI-1.0.0-NPM-RELEASE`, only the private line removed, all other entries byte-identical; script tested here on an npm-packed copy: 12 356 entries, refuses overwrite, refuses a package without the field). Note: `npm publish --dry-run` does not detect EPRIVATE. Name check: yumi-ai / yumiai / yumi_ai / yumi.ai all free; upstream openclaw on npm is 305 MB unpacked, so size is fine. |
| R45B (RC4 Sandbox) | **12/12 PASS**: npm install on clean Windows (443 s, normal registry check), `YUMI AI 1.0.0 (engine 2026.10.6)`, fresh install = Activate, **activation on licence.yumiservices.com with built-in k1/k2 from the Sandbox network**, gateway + dashboard status, gateway log licence line, **admin Suspend → locked with reason (lock screen seen by user)**, **admin On → works (unlock seen)**, deactivate frees seat, uninstall. Evidence `...\YUMI-AI-1.0.0-R45B-RC4-SANDBOX-20261118-190827` |
| R45 (RC4 Sandbox) | install FAILED `ETARGET @agentclientprotocol/sdk@1.7.0`: the run used `--prefer-offline` with a copy of the host npm cache whose package list predates 1.7.0 (published 2 Oct). Not an RC4 problem (WSL test install of the same tgz worked). Fix in R45B: normal registry check + the host's own `npm config get registry`. Evidence `...\YUMI-AI-1.0.0-R45-RC4-SANDBOX-20261118-185153` |
| R44 (RC4 build, WSL) | user's real R33 tree: **all 23 anchors matched**, build OK, help YUMI mode, package **`...\YUMI-AI-1.0.0-RC4-CANDIDATE\yumi-ai-1.0.0.tgz` 72 MB, SHA256 `E3C59CCF94259B9D89239A3A0E4EEC66F8227769EF5DEADD260A74DE3BC720C3`**; customer-style test install: `YUMI AI 1.0.0 (engine 2026.10.6)`, fresh install = "Activate YUMI AI", help lists activate/licence, no OpenClaw docs links, `Usage: yumi`. Live activation from WSL = "Cannot reach the licence server" (network from WSL, not the key — YUMI uses a direct connection when no proxy is configured; V2 from Windows reached the server). Cosmetic: `licence deactivate` on a not-activated install says "server could not be told" — reword in next build. Work folder `~/yumi-build/YUMI-AI-1.0.0-R44-RC4` |
| V2 (licence live) | user PC → https://licence.yumiservices.com with the real YUMI licence module, isolated folder: **12/12 PASS** (HTTPS, k1 signature, foreign key refused, suspend with reason, block with own message, on again, paid-until stop, renew, tampered file locked + repaired, offline banner, deactivate); evidence `...\YUMI-LICENCE-V2-LIVE-20261118-134246\report.log` |
| R42 | clean Sandbox, RC3: **12/12 PASS** incl. safety lock on the background service; evidence `...\YUMI-AI-1.0.0-R42-SANDBOX\results\report.log` |
