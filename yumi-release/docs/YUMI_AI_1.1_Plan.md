# YUMI AI 1.1.0 — plan (draft for owner approval, 20 Nov 2026)

Diagnosis below comes from the published `yumi-ai@1.0.0` package (installed fresh from npm and searched file by file).

## A. Where each "OpenClaw" comes from

| Owner's screenshot | Source found | Fix in 1.1 |
|---|---|---|
| Settings → **Ask YUMI AI** opens a chat titled "OpenClaw · System setup and care", box "Message OpenClaw…" | Page `/custodian` = built-in setup assistant. Title + placeholder are dashboard texts (`custodian.title = "OpenClaw"`, `placeholder = "Message OpenClaw…"`) in the dashboard language files | Rename in all language files |
| Its answer "I can help with OpenClaw setup…" | The AI's built-in system prompt: "You are a personal assistant running inside OpenClaw." (all agents), plus helper prompts ("OpenClaw's realtime voice layer", "exec safety reviewer", "dashboard widget safety reviewer") and 2 setup-assistant skill files | Change every built-in prompt to YUMI AI |
| **Talk** → trigger words `openclaw, claude, computer` | Engine default voice-wake words (`DEFAULT_TRIGGERS` in voicewake). Saying one of them wakes the voice assistant on a device with a microphone | New defaults (e.g. `yumi`, `hey yumi`); replace the old defaults if a customer never changed them |
| **Devices** → `openclaw-control-ui` | That is the customer's own browser dashboard; it connects as a device with the internal client name `openclaw-control-ui` | Show a friendly label "YUMI AI dashboard (browser)". Keep the internal name (changing it would break existing pairings) |
| **MCP** page text + "MCP operator commands" `openclaw mcp …` | Dashboard texts. MCP = standard way to plug extra tools (databases, browsers, company systems) into the AI. The commands are terminal checks: status, doctor, login, reload | Text → YUMI AI, commands → `yumi mcp status --verbose`, `yumi mcp doctor --probe`, `yumi mcp login <name>`, `yumi mcp reload`; remove the outside "Learn more" link |
| "/" command menu in a new chat | Command descriptions from the engine's command list | Covered by the rename pass |
| Settings footer `2026.10.6 · git@ff20c7a*`, Devices "2026.10.6" | Engine version shown instead of the product version | Show "YUMI AI 1.1.0 (engine 2026.10.6)" |

Size of the job (1.0.0): ~6 visible English dashboard strings left, but **~115–120 per translated language × 19 languages** (e.g. zh-CN 118, zh-TW 117, ja-JP 115), and **~475 English sentences in the engine** (CLI help, messages, prompts). Also found: "Join the OpenClaw community on {platform}" prompts (outside links), `docs.openclaw.ai` links, CLI help lines ("Chat with OpenClaw", "Update OpenClaw…", "Run the OpenClaw debug proxy", "Search the live OpenClaw docs").

Other findings:
- **Upstream updates are already off** in 1.0.0 (`yumi update status` → "YUMI AI upstream updates are disabled. Updates are managed through official YUMI releases."). There is no YUMI update channel yet.
- Engine contains a version/telemetry ping to `telemetry.openclaw.ai` (off unless the user opts in) — switch off permanently.
- **Channels**: only Telegram is inside the package. Feishu/Lark, QQ bot, Discord, Slack, WhatsApp are downloaded as add-ons from npm (`@openclaw/feishu` …). The newest add-ons need engine **2026.11.6+** (`@openclaw/feishu@2026.11.6` peer `openclaw >=2026.11.6`, pluginApi `>=2026.11.6`); YUMI runs **2026.10.6** → very likely why adding channels fails.
- **Skills / promos** come from ClawHub (`clawhub.ai`, OpenClaw's overseas store) — may be slow/blocked in China; also blocked on purpose when a plan's "skills" switch is off or the licence is locked.
- Licence signal parser ignores unknown fields → new signed fields (update info) can be added without breaking 1.0.0.

## A2. Findings from the first real customer install (20 Nov, Windows 11, Chinese locale)

From the owner's log + terminal screenshot (log contains a real licence key — not copied anywhere):
- **Terminal / onboarding still show OpenClaw**: window title `openclaw-gateway`; big "OPENCLAW" ASCII logo (shown twice: onboarding and gateway start); "Hi — I'm OpenClaw. I keep this system running."; "Windows detected - OpenClaw runs great on WSL2! … https://docs.openclaw.ai/windows"; "Security disclaimer: OpenClaw runs an AI agent … https://docs.openclaw.ai/gateway/security"; "run `openclaw onboard --classic`"; "Run `openclaw gateway run`"; "openclaw gateway install"; "Run openclaw to open the TUI, or openclaw dashboard"; joke taglines after the version line; log folder `%TEMP%\openclaw\openclaw-yumi-<date>.log`.
- **"Recommended installs"** lists Ollama, LM Studio, Claude Code, Codex CLI with outside links — not useful for China customers.
- **Every start prints an error**: "update status failed to initialize: Installation ownership could not be determined. Run openclaw gateway status --deep … retry openclaw update …" (the disabled upstream updater still initialises).
- **Slow in China**: gateway start ~55–60 s with a phase of exactly ~30 s (`cli.command.config-ready 30130 ms`) = a network timeout; `models.list` 63–67 s; first chat message 65 s. The engine fetches catalogs from overseas hosts: `catalog.openclaw.ai` (model catalog), `models.opencode.ai`, `clawhub.ai/v1/feeds/plugins` (add-on catalog). These are slow/blocked from China, so YUMI waits for timeouts.
- **Tavily web search failed**: `tools.web.search.provider: web_search provider is not available: tavily (install or enable plugin "tavily" …)`. Tavily is **not inside the YUMI package** and is not on npm (`@openclaw/tavily` = 404), so it must come from ClawHub (overseas). The AI then tried to install it itself; the install asked **"Proceed with installation? [y/N]"** inside the gateway window, the AI's tool waited forever ("stalled session … blocked_tool_call" for 8+ minutes) and later installs were refused ("Another plugin or config operation is already running").
- Activation, licence check, model setup (Volcano Engine), dashboard and chat all worked.

## S. Licence server change — offline time (can go live before 1.1, no customer update needed)

Today: the server tells YUMI "works offline until now + N hours" (N = the licence's "Works offline for (hours)", default 72, max 8760). YUMI 1.0.0 simply obeys this value, and separately always stops at the paid-until date.
- **Right now, without any change**: in the admin panel set "Works offline for (hours)" on a licence, e.g. 744 (31 days). The computer receives it at its next successful check-in (about hourly).
- **Proposed server rule (S1)**: new option per licence/plan **"Works offline until the paid-until date"** (default for licences with an end date). Licences with no end date use a long fixed time (proposal 30 days). Paid-until still stops YUMI on that date, even offline (unchanged).
- Trade-offs the owner accepts with S1: while a computer is offline, Suspend/Block and copy detection only take effect when it next connects (the customer has paid for that period anyway); turning the computer's clock back is still detected and locks YUMI.

## B/F/P additions from the customer install
- B: terminal title `yumi-gateway`; YUMI logo/banner instead of the OPENCLAW art; YUMI onboarding texts (no WSL2 advice — YUMI supports native Windows), YUMI security notice without outside links; fixed tagline "Your AI, your way."; log folder `yumi`; remove the "Installation ownership" startup error (YUMI updater replaces it).
- B: "Recommended installs" → YUMI's own short list of China-friendly AI providers (Volcano Engine, DeepSeek, Qwen, Kimi, Zhipu), no outside links.
- **P (new) — speed in China**: use the model/add-on catalogs that ship inside the package, never wait on overseas catalog hosts at start-up (optionally serve our own catalog copy from yumiservices.com later). Target: gateway start < 15 s, first answer limited only by the AI provider. Test with those hosts blocked, like a China network.
- **F (new) — web search**: build Tavily (and other search providers that work from China) into the package; make installs from the AI never wait for a y/N question (non-interactive or refused with a clear message to the user); YUMI facts tell the AI not to install add-ons itself.

## B. Workstreams for 1.1.0

**B. Branding pass (source level, scripted like apply-l2.py, never by editing built files — built dashboard files also have .br/.gz copies)**
1. AI identity: all built-in prompts → YUMI AI (keep the honest "built using the open-source OpenClaw framework" line only in YUMI facts, as decided for 1.0).
2. Ask YUMI AI page, setup-assistant skills, greeting.
3. All dashboard language files: "OpenClaw" → "YUMI AI", `openclaw <cmd>` → `yumi <cmd>`; remove community/social prompts and outside docs links.
4. MCP page, Devices label, Talk wake words (+ migration), version display.
5. CLI help + messages + "/" menu; hide `yumi docs` (searches OpenClaw website) and other upstream-only commands.
6. **Brand guard** in the build: scans the finished package; build fails if visible "OpenClaw" remains outside an allow-list (LICENSE, THIRD_PARTY_NOTICES, README credits — legal requirement).
Kept on purpose: internal IDs, config keys, `OPENCLAW_*` env names, plugin package names, config file name `~/.yumi/openclaw.json` (renaming risks customer data).

**U. YUMI update system (voluntary + forced)**
1. Admin panel "Releases": latest version, minimum allowed version, release notes (中文/English), per-licence hold-back or early access.
2. Licence server adds signed `update` info to the hourly licence check (cannot be faked).
3. YUMI: banner "New version available → Update now" (voluntary). Below the minimum: lock screen "Update required → Update now" (forced). Never forced while offline.
4. Our own `yumi update`: picks the faster registry (China mirror / npm), stops YUMI, installs the exact version, restarts, checks; reinstalls the previous version if anything fails.
5. 1.0.0 customers have no update button: admin can show them a message with the update command.

**F. Feature fixes + tests**
1. Channels: install add-on versions that match YUMI's engine; bundle the China ones (Feishu/Lark, QQ) inside the package.
2. Skills: test ClawHub from China; clear message when blocked by plan or network.
3. Web search providers: test setup; document which work in China.
4. npm 12: handle "allow-scripts" in docs/installer.

**M. macOS**
Test on GitHub's Mac machines (Apple Silicon + Intel) from the private repo: install from npm, version, activate a test key (stored as a GitHub secret), gateway + dashboard, licence lock/unlock, deactivate. Fix what fails; then add Mac steps to the website.

**L. Dashboard language (how it works)**
Browser language decides (zh → 简体; zh-TW/HK/MO → 繁體) unless the customer picks a language in Settings → Appearance, which is saved in YUMI's config (applies to every browser on that PC). Only the chosen language file is loaded. Only dashboard text changes; the AI answers in the language you write; the terminal stays English.

## C. Tests before release
- Linux here: brand-guard scan, licence e2e, build checks.
- Windows Sandbox R50: clean install of 1.1.0-beta from npm (China mirror), every page checked for OpenClaw, Ask YUMI AI answers as YUMI, Talk words, MCP commands, add Feishu/Telegram channel, install a skill, search provider, update banner (beta → newer beta), forced update lock, licence suspend/on.
- macOS CI run.
- Then publish 1.1.0 (npm + GitHub release + website text).

## D. Decisions for the owner
1. Name: **1.1.0** for this (2.0 = Windows EXE installer with Node built in, own skill store).
2. Wake words: `yumi`, `hey yumi` (+ a Chinese one?).
3. Dashboard languages: keep all 20, or only English + 简体 + 繁體.
4. Updates: voluntary by default; forced only when the admin sets a minimum version. No silent auto-update.
5. Channels to support first (Feishu/Lark, QQ, WeCom, DingTalk, Telegram…).
6. Skills store: keep ClawHub for now, or a curated list on our own server (2.0).
7. OK to use GitHub Mac machines for testing (private repos use paid minutes after the free allowance).
8. Offline rule (S1): "until paid-until date" for licences with an end date, 30 days for no-end-date licences? Do it now (server only) or with 1.1?

## E. Owner decisions (20 Nov 2026)
- Version **1.1.0**. Updates: voluntary + forced as planned. Mac: test later.
- Dashboard languages: **English + 简体中文 only** (others disabled). AI replies in the customer's language (Chinese in → Chinese out).
- Channels that must work: **QQ, WeChat, Feishu, WhatsApp** (others if possible).
- Keep **ClawHub** (owner: works in China) — test ClawHub/npm add-ons with `yumi` commands.
- Give the AI real YUMI knowledge so "install Feishu / Tavily" in chat uses correct `yumi` commands.
- Offline rule S1: done first (server only).

## F. How "install Tavily" in chat works today (diagnosed in 1.0.0)
The model knows nothing about YUMI. Each turn the gateway sends: built-in instructions (identity "running inside OpenClaw"; section "## OpenClaw Control": "Gateway restart, config, channels, plugins, agents, models/providers: ask `openclaw`" = the built-in setup agent, agentId `openclaw`, same one behind "Ask YUMI AI"; section "## Documentation": docs.openclaw.ai + github.com/openclaw/openclaw), the tool list, skills list, workspace files (AGENTS.md with YUMI facts) and the chat. The model answers with tool calls; the gateway runs them on the PC (hidden shell; `openclaw …` is mapped to YUMI by the safety shim) and returns the output; repeat until the final answer. A command that asks "Proceed? [y/N]" has nobody to answer → stuck (customer log).
Fix (task "YUMI knowledge"): YUMI identity; tool shown to the model as `yumi`; local YUMI guide inside the package instead of OpenClaw web docs (exact commands for QQ/WeChat/Feishu/WhatsApp, Tavily & other search, models, China notes, always `--yes`); stdin closed for commands the AI runs so prompts fail fast instead of hanging; reply in the user's language.

Add-on facts (npm, 20 Nov): `@openclaw/qqbot` 2026.7.1 (needs ≥2026.7.1 → fits 2026.10.6); `@openclaw/feishu` and `@openclaw/whatsapp` latest 2026.11.6 need ≥2026.11.6 (pick an older matching build); no WeChat, WeCom, DingTalk, Tavily, Brave, Exa, SearXNG packages under `@openclaw` on npm → ClawHub only. clawhub.ai is blocked from Claude's environment → ClawHub tests on the owner's PC or after allowing clawhub.ai in the session network.

## G. Status (22 Nov 2026) — branch `yumi-1.1` on GitHub (main / release/1.0.0 untouched = 1.0.0)

**Done (built, tested here):**
| Item | Proof |
|---|---|
| B. YUMI branding everywhere (dashboard, terminal, AI instructions), English + 简体中文 only, bilingual lock screen | 0 "OpenClaw" on 9 dashboard pages (zh + en); screenshots |
| F. YUMI knowledge for the AI (`yumi-setup` guide), AI-run commands never wait for y/N | PTY tests; QQ 2.0.3 + WeChat 2.4.10 install OK; Feishu, WhatsApp, Tavily and other search built in |
| S1. Offline until the paid-until date (server) | PHP + Node tests; not uploaded yet (owner sets offline hours per licence meanwhile) |
| U. Update system: admin "YUMI AI updates" (latest, minimum, notes), signed offer, banner + "Update now", "Update required" (online only), `yumi update`, fastest registry with the signed file, automatic rollback | licence tests PHP 33/33, Node 49/49; updater 16 unit tests; real npm end-to-end 11/11 (Linux); **Windows Sandbox R50F 15/15**; dashboard screenshots EN/中文 |
| P. China speed: no telemetry / update check / remote catalog calls to overseas hosts | packaged YUMI gateway: 0 outside connections in 100 s; "Installation ownership" error gone |
| China mirror problem (1.0.0) | cause found (publish-day placeholder); mirror now correct (M1B); fast China command back on the website (zip 21c) |
| Package builder `yumi-release/build/yumi-package.sh` | **1.1.0 build 4 `yumi-ai-1.1.0-build4.tgz`** (inside: yumi-ai@1.1.0): 59 MB packed, not marked private (publishable as tested), SHA256 `48DA9DC13827C74F724B265A29C431528E88C22ED0537185E74B7EDE52835998` (builds 1–3 = R51, R51C/R52*, R51D; none published) |
| Release kit (waits for R51 + owner go-ahead) | server zip `YUMI-Server-Update-S1U-2026-11-22.zip` (SHA256 `702cbbec…8ff17b8`), publish block `YUMI-P2-Publish-1.1.0.ps1.txt`, website `YUMI-AI-Site-2026-11-22-v1.1.zip` (SHA256 `4268772e…9375162`), customer message `docs/YUMI_AI_1.1_Customer_Update_Message.md` |

**Windows proof so far (owner PC, Windows Sandbox):** R50 14/23 → R50B (test mistake: login token) → R50C 8/9 → R50D 10/13 → R50E 8/13 → **R50F 15/15**: dashboard "Update now" through the background service (rc.1 → rc.2), `yumi update` hands off to the background (rc.2 → rc.3), a broken version is put back automatically (rc.4 → rc.3), `yumi update --status`, the AI cannot update. Fixes found on the way: helper started through WMI (survives the service stop), schtasks stop/start, CLI hand-off (no locked files), wait up to 10 minutes for YUMI after an update (it needed ~230 s), YUMI wording on the dashboard's loading/retry screen.

**R51 (22 Nov, owner PC, Sandbox): 25/28.** PASS: 1.0.0 from the China mirror (55 s), activation, service; `npm install` while 1.0.0 runs works (no locked file, exit 0; the old service keeps running until restarted); stop / install / start → 1.1.0, licence kept (no new activation), login token + settings kept, gateway status clean, dashboard page YUMI (0 "OpenClaw", app file 200), Feishu/WhatsApp, ClawHub search + install, Tavily, `update --check` (no older version offered), AI guard, **"Update now" from the final 1.1.0 file → 1.1.1-r51.1 RESULT ok** (YUMI answered 415 s after the restart: the 10-minute wait was needed), licence kept, deactivate, cleanup. **FAIL 14a/14b/14d: QQ and WeChat add-on installs failed after the 1.0 → 1.1 upgrade** (both passed in R50 on a fresh 1.1 install). The test only logged PowerShell's "NativeCommandError" line, not the real error → cause unknown. Also seen: `yumi gateway stop` from a script is refused without `--force` (by design; typed in Command Prompt it works) and its text is still upstream wording ("operator's running gateway service … --dev").

**R51B (23 Nov, owner PC, no key): the add-ons are not broken by the upgrade.** Same steps as R51 (1.0.0 from the China mirror, service, 1.1.0 over it), full output: QQ installed (exit 0, **278 s**), WeChat 2.4.10 installed (exit 0, 108 s), both enabled. npm's add-on install limit is 300 s, so in R51 QQ most likely ran past it. Registry timing in the Sandbox: npmjs.org 3.4 s / 0.5 s, China mirror 0.6 s / 0.3 s for the add-on info. (ClawHub skill install exit 1 here: no licence active in R51B; it passed in R51 with a licence.)

**Fixes after R51/R51B (branch `yumi-1.1`):**
- 830a3ee6 add-ons: YUMI picks the registry that answers fastest (China mirror or npmjs.org) before npm looks up or installs an add-on (`src/yumi/npm-registry.ts`, once per process via `npm_config_registry`); a registry the user set (env or npmrc) is kept; the list is shared with the updater. The CLI prints "Downloading from registry.npmmirror.com (faster here)."
- 4d2cb936 update: the helper reads the Windows task state through Task Scheduler COM (language independent), waits after /End until the task is not running, checks after /Run that it is running and starts it again (3 tries), logging each step; dashboard safety reload only while YUMI is still connected; "up to about 10 minutes" wording (dashboard EN/中文, `yumi update`); YUMI wording for the `gateway stop`/`gateway run` script refusals.
- Known, not from this work: `src/plugins/install.npm-spec.test.ts` 24 failures = licence-gate refusals ("Activate YUMI AI"), same without these changes.

**Next:** R51C (build 2 file, TEST key): as R51 plus add-on output + which registry, `--force` for script stops (R51's 14d restart was quietly refused), update log must show "task is running", and an info comparison of YUMI started directly vs as the background task (task priority 7 suspicion for the ~70 s starts).

**R51C (23 Nov, build 2): 28/28 PASS.** Upgrade from 1.0.0 (licence, token, settings kept), dashboard, ClawHub, QQ (106 s) + WeChat (136 s), Tavily, Update now from build 2 → 1.1.1-r51.1 (helper: task running after 3 s, YUMI answered after 393 s, RESULT ok), deactivate. Two findings: (1) add-ons did **not** use the China mirror: the "user set a registry?" check ran `npm config list` with a 5 s limit and treated a slow/failed npm as "yes" → fixed 3edf5635 (reads env + npmrc files directly; the install now prints where add-ons come from). (2) YUMI starts much slower as the background task: direct start answered in 58 s, the task in 201 s; after Update now the YUMI process itself needed 232 s (direct 57 s). Suspect: the task's Priority 7 (below-normal CPU and low disk priority on Windows) plus the task supervisor process starting first. **R52** (no key) measures direct vs task priority 7 vs 5, warm vs new program files, and when the supervisor and YUMI processes start.

**R52 (23 Nov, no key):** the priority change did not apply (all task trials ran at 7), but the timings show a **fixed ~3-minute wait, not slowness**: as the task the supervisor started at +1 s and the YUMI process at +183–186 s in all 6 trials (warm or new files); started directly YUMI answered in 38 s the first time and 211–212 s every later time. Every stop in R52 was a hard kill (`schtasks /End` / `taskkill /F`), like the updater's stop and like Windows shutting down. Linux: hard kill + restart = 12 s every time (no wait) → Windows-specific. Lead: lock files left by a killed YUMI (gateway lock under the temp folder; owner check on Windows falls back to "alive" when it cannot inspect the process; lock retries 20× up to 10 s ≈ 2–4 min). **R52B** (no key) records YUMI's startup steps and log lines about locks after a hard stop, then deletes the leftover locks and starts again.

**R52B (23 Nov):** not a lock: deleting the leftover lock files changed nothing (run2 222 s, run3 212 s; run1 fresh 40 s). After a hard stop **every early startup step is ~10× slower** for about 3 minutes (choose environment 4 s → 40 s, settings check 3.6 → 17.8 s, state snapshot 2.2 → 53.8 s), later steps normal → the computer is busy with something else. YUMI starts helper processes in their own process groups (spawn-broker workers); on Linux they exit 2 s after the gateway dies; on Windows they may live on. **R52C** watches CPU per process for 3 minutes after a hard stop, then compares: start after waiting, start after also ending every leftover node.exe, start at once.

**R52C (23 Nov):** after a hard stop the computer was idle (no process above 0.7 CPU-s per 30 s, no YUMI node.exe left), yet the next start was still slow after waiting 3 minutes (214 s) and after ending every node.exe (208 s). → Not contention and not leftover processes: **every start after an unclean stop is slow**, whatever the timing.

**Cause found (Linux measurement, ac382d01):** a start after a hard kill makes **73 start-time lookups of the dead previous owner**, 70 of them for one lock (`<state>/tmp/openclaw*/state.<hash>.lock`, checked repeatedly during startup by `inspectStaleLockOwner`, which reads the start time before the cheap "is it dead" check). On Linux each lookup reads `/proc` (instant). On Windows the native query returns nothing for a gone process and the code then started **PowerShell and WMIC every time** (seconds each) → about 3 minutes per restart. Fix: `readWindowsProcessStartTimeSync` returns at once when `process.kill(pid, 0)` says ESRCH (EPERM and others keep the fallbacks). Affects every Windows start after the updater, `taskkill`, power loss and likely Windows shutdown — also 1.0.

**Build 3** = build 2 + add-on registry decided without npm (3edf5635) + this Windows fix (ac382d01). **R51D** = R51C + two new checks: add-ons say where they download from; after a hard stop YUMI answers again within 150 s (R51C: 201 s).

**R51D (23 Nov, build 3): 28/30.** The Windows restart fix works: "Update now" finished in **120 s** (R51C 460 s), YUMI answered **53 s** after the task start (R51C 393 s), YUMI's own startup 51–79 s in every start. Upgrade, licence, dashboard, ClawHub, QQ/WeChat (107/130 s), Tavily, update checks, deactivate all PASS.
- FAIL 21b (162 s, limit 150 s): measures `yumi gateway start` typed after a hard stop; the command itself adds ~85 s before YUMI's own 76 s start (the task started by Windows or the updater answers in ~53 s). Customers rarely run it (YUMI starts through the task at login/boot) → info only from R51E; look at the start command in 1.1.1.
- FAIL 14e (no source line): with YUMI running the Gateway performs CLI add-on installs (`plugins.install`) and its install logger only reports progress. On Linux the Gateway path does run the registry probe. But a latency probe can pick npmjs.org in China while npmjs.org downloads stay slow → b57a89d9: in a mainland China time zone the China mirror goes first whenever it answers (add-ons and updates, one helper); elsewhere the fastest; the decision with both timings goes to YUMI's log (`yumi/add-ons`).

**Build 4** = build 3 + China-first registry rule + log line. **R51E** = R51D with 14e reading YUMI's log (must say registry.npmmirror.com), new 19b (YUMI back within 3 minutes after the update restart), 21b as info.

**R51E (23 Nov, build 4): 30/30 PASS — build 4 is the 1.1.0 release file.** 1.0.0 → 1.1.0 upgrade (licence, token, settings kept), dashboard YUMI, Feishu/WhatsApp, ClawHub, QQ (108 s) + WeChat (132 s) **from the China mirror** (log: mirror 220 ms, npmjs.org 990 ms; install time on Windows is mostly npm itself, the mirror guards against slow npmjs.org nights like R51), Tavily, update checks, AI guard, **Update now 120 s, YUMI back 56 s after the restart** (R51C 460 s / 393 s), deactivate. Info: `yumi gateway start` after a hard stop 145 s (the command adds time; task start at login/after updates ~55 s) → 1.1.1.

**Next (in order) — release, each step only with the owner's go-ahead:**
1. ✅ (24 Nov, live on both sites) Upload the licence server update **`YUMI-Server-Update-S2-2026-11-24.zip`** (replaces S1/S1U; 7 files into BOTH folders `public_html/licence` and `public_html/yumi-admin`; safe for 1.0 and 1.1 customers). S2 = S1 + YUMI AI updates + owner's admin requests: password-only login with the authenticator only for risky actions (Settings, Admins, deleting logs; 15-minute unlock), sub-admins (Manager / Viewer), licence keys shown again (new keys, encrypted with `yumi-private/keys/keyview.secret`), main admin deletes logs, confirm page before paid-until changes; the database upgrades itself (two columns, nothing deleted). PHP tests 42/42 (5 runs built-in server, 3 runs Apache).
2. ✅ (24 Nov, confirmed on npm: exact build 4, latest = 1.1.0) **Publish 1.1.0** with P2 (`YUMI-P2-Publish-1.1.0.ps1.txt`; publishes exactly `yumi-ai-1.1.0-build4.tgz` SHA256 `48DA9DC13827C74F724B265A29C431528E88C22ED0537185E74B7EDE52835998` as yumi-ai@1.1.0; owner's npm login + 2FA).
3. ✅ (24 Nov) M1B: the China mirror serves 1.1.0, same file as npmjs.org.
4. ✅ (24 Nov, by the owner; verified) GitHub: tag v1.1.0 on `yumi-1.1` (commit a383bb24 or later docs-only) + release with the npm file; main stays 1.0.0 until the owner decides.
5. ✅ (24 Nov, website verified live) Upload the website `YUMI-AI-Site-2026-11-22-v1.1.zip`; send the customer message (EN/中文) to 1.0 customers.
6. Admin panel → Settings → YUMI AI updates: Latest 1.1.0 (optional; 1.1.1 and later are announced here).
7. ➜ **Next version: see `YUMI_AI_1.1.1_Plan.md`** (25 Nov; evidence, backlog, test plan R53). Earlier 1.1.1 list: `yumi gateway start` extra ~85 s on Windows; Windows start-up speed (fewer, larger files); Mac test; brand guard in the build; npm 12 allow-scripts; AI-run installs in a real chat; the task supervisor process title "openclaw-gateway".
