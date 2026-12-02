# YUMI AI — plan for the next version (1.1.1, then 1.2)

**As of:** 2 December 2026 (decisions taken; Mac added). First written 25 November 2026. **Branch for the work:** `yumi-1.1-next`, a new branch from `yumi-1.1`. `yumi-1.1` keeps the released 1.1.0; `main` and `release/1.0.0` stay at 1.0.0.

## 0. Where we are

- **1.1.0 is released and checked.**
  - npm (`yumi-ai@1.1.0`, build 4, latest) and the China mirror.
  - GitHub release v1.1.0 (tag → `7159a3c5`).
  - Website 1.1 at ai.yumiservices.com.
  - Licence server and admin panel S2 on both sites.
- **Owner to-dos (not code):**
  - Send the customer message.
  - Delete leftover zips from the web folders.
  - Optional: in the admin panel, set "Latest" to 1.1.0.
- **Rules carried over from 1.0 and 1.1:**
  - Never change or delete the working Windows YUMI, the separate OpenClaw, customer data, or old release drafts/trackers.
  - No Windows security policy changes.
  - No EXE/NSIS installer in this track.
  - No credentials in chat or scripts (test scripts hide keys).
  - Nothing is called release-ready until the Windows package, commands, gateway, dashboard, branding and licence are tested.
  - Version 1.0 and 1.1 code stays as it is. New work goes on a new branch.

## 1. Evidence (all in the repo)

| Folder / file | What it is |
|---|---|
| `yumi-release/evidence/1.1-windows-tests/` | 16 Windows Sandbox outputs R50 to R52C plus M1B, with an index in its README. R51E 30/30 = the released file. |
| `yumi-release/evidence/1.1.0-user-sandbox-2026-11-25/console-log.txt` | The owner's own test of the published 1.1.0, following the website steps in a fresh Windows Sandbox: install, activate, onboard Quick start, dashboard, chat. Licence key and e-mail hidden. |
| `yumi-release/evidence/1.1.0-user-sandbox-2026-11-25/chat-tavily-timeout.webp` | Screenshot: "install the tavily search engine please" → technical timeout error. |
| `yumi-release/docs/YUMI_AI_1.1_Plan.md` §G | Analysis of every 1.1 run (causes, fixes, numbers). |

`console-log.txt:NNN` below means that line of the owner's log.

## 2. Problems found

### A. Customers notice these. Fix in 1.1.1.

**A1. The guided setup never installs YUMI's background task.** *(new, most important)*
- **What happens:** a customer who follows the website runs `yumi onboard` → Quick start. YUMI then runs **only inside that window**:
  - "Gateway: service installation skipped" (`console-log.txt:150`).
  - "Gateway is running in the foreground. Press Ctrl+C to stop." (`:273`).
- **What the customer sees:**
  - Closing the window stops YUMI.
  - After a restart of the computer YUMI does not start by itself.
  - The dashboard's **Update now** refuses with "YUMI AI is running in a terminal window … run `yumi update`" (`src/gateway/server-methods/yumi-update.ts:13`).
- **Why it matters now:** 1.1.1 is meant to be the first real "Update now", so many 1.1.0 customers could not use the button.
- **Cause:** the upstream Quick start always passes `installDaemon: false` (`src/commands/onboard-guided.ts:540`).
- **Not covered by the tests:** R50 to R51E installed the task with `yumi gateway install`, so this customer path was never tested.
- **Fix (proposal):** for YUMI, Quick start installs the Windows background task (the same Scheduled Task R51E tested), starts YUMI through it and then opens the dashboard. If the install fails, YUMI says so plainly and gives `yumi gateway install`.
- **For customers already on 1.1.0:** `yumi update` and the first start of 1.1.1 offer to install the task when it is missing.

**A2. The AI-timeout message is technical.**
- **What happens:** the screenshot shows "increase `models.providers.<id>.timeoutSeconds` … `agents.defaults.timeoutSeconds` …". The customer waited **7.6 minutes** for it (`console-log.txt:710`, run time 457 s).
- **Cause in this test:** the Sandbox was paused for 259 s (`:388`, not a YUMI bug), then Volcano Engine sent nothing for 120 s twice.
- **Fix:** a YUMI message in EN and 中文, for example: "Your AI provider (Volcano Engine) did not answer for 2 minutes. Check the internet connection and your provider account, then try again." Keep the technical text under "Details".
- **Source:** `src/agents/embedded-agent-runner/run/terminal-timeout.ts:60`.

**A3. The YUMI wording filter leaves holes in the terminal.**
- **What happens:** "Security guide:" with nothing after it (`console-log.txt:95`). Box borders are pushed out of line when `openclaw` becomes `yumi` (`:150`).
- **Cause:** `src/yumi/brand-text.ts` removes `docs.openclaw.ai` links and renames words **after** the box is drawn. The label stays behind and the line gets shorter.
- **Fix:** apply the YUMI wording before the text is laid out. Drop the "Docs:" or "Security guide:" label together with the link, or point it to a YUMI help page on ai.yumiservices.com.

**A4. "Recommended installs" still lists Ollama, LM Studio, Claude Code and Codex CLI with overseas links** (`console-log.txt:114`).
- **Cause:** this was planned in 1.1 (plan §B) but not done.
- **Fix:** replace it with YUMI's short list of providers that work in China (Volcano Engine, DeepSeek, Qwen, Kimi, Zhipu), without outside links, or hide the box.

**A5. `yumi gateway start` after a hard stop is slow.**
- **Numbers:** 145 s (R51E) and 162 s (R51D). YUMI started by its task answers in 53 to 61 s, so the command itself adds about 85 s.
- **Evidence:** `R51E.txt` INFO lines 93–94.
- **Next step:** measure what the start command waits for (health probe, port wait or a stale check), then fix it.
- **Why it matters:** after A1 more customers will use the task, but the website lists this command.

**A6. Overseas pictures in China slow the add-on and skill pages.**
- **What happens:** 9 picture downloads timed out after 5 s each, from avatars.githubusercontent.com, github.com and clawhub.ai (`console-log.txt:332-350`).
- **Fix:** in mainland China (the same time-zone rule as the add-on mirror), skip or shorten these picture fetches and show a placeholder.

**A7. The npm 12 install-scripts warning needs a check.**
- **What npm 11.19 says:** "6 packages have install scripts not yet covered by allowScripts", **including yumi-ai's own postinstall** and koffi and esbuild (`console-log.txt:37-45`).
- **What else the log shows:** npm already offers 12.2.3 (`:47`).
- **The risk:** if npm 12 skips these scripts by default, a customer who updates npm gets a YUMI without its bundled plugins setup.
- **To do:**
  - Test `npm install -g yumi-ai` with npm 12 in the Sandbox.
  - If scripts are skipped, either do the postinstall work at YUMI's first start, or add the needed allow-scripts setting to the website command.

### B. Check during 1.1.1, fix only if small

- **B1. First chat message took 16.5 s.** Preparation took 7.3 s and reply set-up 9.3 s (`console-log.txt:320`); later messages took about 2 s. Option: warm up after start.
- **B2. The first-run greeting timed out after 20 s** (`console-log.txt:349`, `openclaw-greeting`). Check what the customer sees. Raise the limit for slow providers, or skip.
- **B3. Noise in the setup window.** Lines such as "Older local CLI/SDK versions can bypass …" (`:208`), 12 lines of "skills watcher using fallback polling" (`:295`) and "mcp.app.discover ✗ FORBIDDEN". Most of this disappears with A1 (no foreground window); hide the rest for YUMI.
- **B4. Admin panel CSS/JS is cached for 7 days by the CDN.** Add `?v=` version links so a server update shows at once. Learned during the S2 upload.

### C. Bigger work. Plan 1.2.

- **C1. Windows start-up takes 51–92 s every time, against 12–16 s on Linux.**
  - R51E: 62, 63, 92, 86, 53, 60 and 77 s.
  - The package has 6,586 files (4,137 code chunks), read one by one on Windows.
  - Idea: fewer, larger files. Measure each step the way R52 did.
- **C2. Add-on installs take 108–132 s on Windows, even from the China mirror** (R51E 14a/b). Most of the time is npm itself. Try npm options (prefer-offline, no audit) and smaller add-on dependencies.
- **C3. Upstream names still visible:**
  - Log folder `%TEMP%\openclaw\openclaw-yumi-*.log`.
  - Process / window title `openclaw-gateway`.
  - The engine may use these names to find its own processes, so change them with care and test.
- **C4. npm warnings during install:** ERESOLVE for audio-decode (baileys wants ^2.1.3, YUMI ships 3.12.0) and deprecated node-domexception (`console-log.txt:10-31`). They look scary but are harmless; fix with a package override if it is safe.
- **C5. Brand guard in the build:** a check that fails the build when customer-visible text (terminal, wizard, dashboard) contains "OpenClaw" or `openclaw.ai`. It would have caught A3 and A4. It can go into 1.1.1 already because it is a test only.
- **C6. Mac:** moved into 1.1.1. See section 7 (the owner now has a Mac).
- **C7. Licence server:**
  - The licence API also answers on admin.yumiservices.com (`/v1/health`). Decide whether to block `/v1` there.
  - The Node licence edition lacks the S2 features (the live server is PHP). Either freeze it or bring it level.
- **C8. AI-run add-on install from a chat ("install Tavily") was never tested end to end on Windows.** Tavily is built in; the AI should turn it on rather than download it.
- **C9. Kept for later at the owner's choice:** admin payments and customer front end, renaming the config file to `yumi.json`, the EXE installer (not in this track).

### D. Not bugs (for the record)

- **Licence keys made before S2 cannot be shown.** Only their fingerprint was stored. "Reset key" gives a new one that can be shown.
- **"Process was frozen ~259 s" is Windows Sandbox being paused,** not YUMI.
- **This cloud session cannot create GitHub releases or tags (403).** The owner does them on the GitHub web page.

## 3. Versions

**1.1.1: Windows fixes and Mac support, delivered as the first real "Update now"**
- **In:**
  - A1 to A7, C5 (brand guard), B4, plus any of B1–B3 that is small.
  - **Mac support (section 7):** the Mac fixes MAC1 finds, Mac steps on the website, and the MAC2 test.
- **Out:** anything that changes customer data or the settings layout.
- **Mac rule:** if MAC1 finds a problem that needs bigger work, 1.1.1 ships for Windows first and Mac follows in 1.1.2. Mac is never blocked by Windows, and Windows is never held back by Mac.
- **Delivery:**
  1. Publish to npm.
  2. China mirror check (M1B).
  3. GitHub release by the owner.
  4. Website: Windows steps (if commands change) and the new Mac steps.
  5. Admin panel → YUMI AI updates → **Latest 1.1.1**, voluntary, no minimum (decision Q2).
  6. Customers see the banner and press Update now, or run `yumi update`.

**1.2: speed.** C1 Windows start-up, C2 add-on time, C3 names, C4, C7, C8.

## 4. Test plan for 1.1.1

1. **Here (Linux):**
   - Unit tests for each fix: the onboard task install (Windows and Mac paths mocked), the timeout message EN/中文, the brand filter on boxes, the recommended list, China picture skip, the brand guard, "Terminal" wording on Mac.
   - Full build and package with `yumi-release/build/yumi-package.sh`.
   - PHP e2e if the server changes.
2. **R53, the owner's Windows Sandbox, fresh.** It follows the **website exactly**, not a test shortcut:
   - Node → `npm install -g yumi-ai` (1.1.0 from npm) → activate → `yumi onboard` Quick start.
   - Then the background task is installed? Close the window, check that YUMI still answers, and check it after a task restart.
   - 1.1.0 → 1.1.1 through the admin-style offer on a test registry and **Update now** (as R51E steps 17–21). The customer who stayed on the foreground window gets the "install the task" offer.
   - Chat checks: "install Tavily" from the chat, and the AI-timeout message with an unreachable test provider.
   - The terminal has no empty "Security guide", aligned boxes, and the YUMI recommended list.
   - The npm 12 variant: install with npm 12 and check that the bundled plugins are present.
3. **MAC2, the owner's Mac** (section 7): the same checks with the 1.1.1 candidate, following the new Mac website steps.
   - Run it with the VPN on (customers with a fake-IP VPN): the AI reads a web page, and the ClawHub catalog is not blocked in the log.
   - Then a short check with the VPN off (customers without one): web page reading still works, and no new warnings appear.
   - After Update now, the YUMI process must be a new one (F1 fix).
4. **Only after R53 (and MAC2 for Mac) pass:** the owner's go-ahead → publish (a P2-style block for 1.1.1).

## 5. Order of work

1. ✅ Decisions Q1–Q4 taken (section 6).
2. **Now, the owner:** run **MAC1** on the Mac (section 7). It needs no YUMI files, only the TEST licence key.
3. **Now, here:**
   - ✅ Created `yumi-1.1-next` from `yumi-1.1`.
   - ✅ **A1 done in code** (3f4777ad): with YUMI, Quick start installs the background service (Windows task, Mac LaunchAgent) and opens the dashboard against it. A failed install falls back to the setup window with a plain note. Tests: Quick start 9/9, onboarding 59/59, type check clean. Windows proof follows in R53, Mac proof in MAC2.
   - **Customers already on 1.1.0:** nothing extra is needed. When YUMI is not running, `yumi dashboard` (the website's "next time" step) already offers "install and start the background service". The update is offered in the dashboard; in window mode the 1.1.0 dashboard says to close the window and run `yumi update`.
   - ✅ **M2 done** (3f4777ad): customer hints say "Terminal" on Mac and "Command Prompt" on Windows.
4. ✅ **A3 + C5** (34f88efe):
   - Setup boxes are reworded before they are laid out. The terminal package gained a small text hook, which YUMI uses in an interactive terminal.
   - A link's label ("Security guide:", "Docs:", 文档：, a dash) now goes with the link.
   - Notes that held only links disappear.
   - A guard test checks every English and Chinese setup text: 18 problem strings before, 0 now.
5. ✅ **A4** (935c0709): when no AI access is found, setup lists China-friendly providers (More… → Volcano Engine, DeepSeek, Qwen Cloud, Moonshot AI (Kimi), Z.AI) instead of Ollama, LM Studio, Claude Code and Codex (EN, 简体, 繁體).
6. ✅ **B4** (ae616d19): admin.css, admin.js and qrcode.js links carry `?v=<content hash>`. PHP e2e 42/42 with the built-in server and with Apache. **This needs a server upload with the 1.1.1 release (web.php only).**
7. ✅ **A2** (91c2e883): an AI timeout in YUMI says, in English and Chinese, that the AI provider did not answer in time and what to check (internet connection, provider balance and API key). No config key names; the technical text stays in the log.
8. ✅ **M3** (91c2e883): before updating, the updater checks that this user can write YUMI's files. A sudo install (Mac) or an administrator install (Windows) gets the exact command to run instead of a failure halfway.
9. ✅ **A7 checked here** (2 Dec): **npm 12.2.3 blocks all install scripts** ("6 packages had install scripts blocked"; npm 11.19 only warned). YUMI 1.1.0 installed with npm 12 on Linux still works: `yumi --version`, koffi and esbuild load, fs-safe is "ready", the gateway starts in 11 s. What is lost is YUMI's clean-up of old files after an update. Fix (91c2e883): the updater passes `--allow-scripts=yumi-ai,koffi,esbuild,protobufjs,baileys,@google/genai`, which npm 11.19 and 12 both accept, so updates run the same scripts as with npm 11 today. Windows and Mac with npm 12 are checked in R53 and MAC2. The website install command can get the same option with 1.1.1.
10. Next: A6 China pictures, A5 `gateway start` on Windows, M1/M6 Mac website steps, M4 admin "macOS" name, then the 1.1.1 candidate build → R53 (Windows) + MAC2 (Mac) → fixes → publish with the owner's go-ahead.

## 6. Decisions (owner, 2 December 2026)

- **Q1 → yes.** Quick start installs the background task automatically, so YUMI keeps running and starts with the computer. On Windows this is the Scheduled Task; on Mac it is the LaunchAgent.
- **Q2 → yes.** 1.1.1 is a voluntary update through admin "Latest", with no minimum version.
- **Q3 → Mac now.** The owner has a Mac, so Mac support is part of 1.1.1 (section 7).
- **Q4 → no untested advice.** Current customers get no workaround message before it is tested. The 1.1.1 update fixes it for them.

## 7. Mac track (new, 2 December 2026)

### 7.1 Starting point

- **The package can run on Mac.** The npm package `yumi-ai` is the same for every system, and the engine (upstream OpenClaw) supports macOS:
  - background service = LaunchAgent;
  - native parts = koffi and sqlite-vec, which have Mac builds.
- **YUMI's own parts were never run on a Mac:**
  - licence: a device key pair, the same on every system, so it should work;
  - updater: on Mac it uses `yumi gateway stop/start`; on Linux this path is proven by the end-to-end test;
  - China registry choice;
  - YUMI wording.
- **The owner's Mac has no YUMI files.** MAC1 downloads everything itself: Node from the China mirror or nodejs.org (checked against the official fingerprints), and YUMI 1.1.0 from npm.

### 7.2 What we already know from the code (fix in 1.1.1)

| # | Item | Why |
|---|---|---|
| M1 | **How customers install Node on Mac** | The official Node installer (.pkg) needs the admin password and puts npm's global folder in `/usr/local`, owned by the system. `npm install -g yumi-ai` then fails without `sudo`. **With `sudo`, YUMI's files belong to root, so "Update now" can never write them.** Node from Homebrew may be a version YUMI does not accept (YUMI needs 24.22.1 or newer 24.x, or 26.12.1+). **Proposal:** YUMI's own Node 24 in the customer's home folder (no admin password, no sudo, updates work), set up by copy-paste commands on the website. MAC1 uses exactly this. |
| M2 | **"Command Prompt" wording on Mac** | 9 places, in 5 files: the updater, the dashboard update message and terminal hints. On Mac they must say "Terminal". |
| M3 | **The updater checks that it can write before it starts** | If YUMI was installed with sudo anyway, say so clearly ("YUMI was installed with administrator rights; run …") instead of failing halfway. |
| M4 | **The admin panel shows "darwin 24.x"** | Show "macOS 15" instead (a server display change only). |
| M5 | **Brand: the LaunchAgent is called `ai.openclaw.yumi`** | Users can see it in System Settings → General → Login Items. Renaming it touches the engine's service code, as the Windows task name did, so it is 1.1.1 only if it is small, otherwise 1.2. |
| M6 | **Website Mac tab** | Steps: Terminal → Node commands → `npm install -g yumi-ai` (China or global) → `yumi activate` → `yumi onboard` → `yumi dashboard`, plus Mac commands and uninstall. |

### 7.3 What MAC1 will tell us (unknowns)

- **Does the update helper survive when launchd stops YUMI?** On Windows the first version did not (R50E). On Mac the helper runs in its own session, so it should, but this is the most important Mac check.
- Start-up time on Mac. It is expected to be fast like Linux (12–16 s), which makes it a useful comparison for C1.
- Whether add-ons come from the China mirror, and how long they take.
- Licence activation, check-in and deactivation from a Mac.
- Dashboard branding, and terminal branding (MAC1 runs commands in a real terminal so the YUMI wording filter is active).
- Process names and the LaunchAgent settings (starts at login, restarts after a crash).
- Anything else that breaks.

### 7.4 MAC1: first Mac test (the owner runs it now)

- **Files:** `yumi-release/test-scripts/YUMI-MAC1-Mac-Test.sh`.
- **To start:** download it from the chat, then in Terminal run `bash ~/Downloads/YUMI-MAC1-Mac-Test.sh`.
- **Duration:** about 20–40 minutes.
- **Best place to run it:** a separate standard Mac user account "YUMI Test" (System Settings → Users & Groups → Add User). This is the Mac version of Windows Sandbox: a clean customer-like account, and nothing touches the owner's own account. It can be deleted afterwards. The script also works in the owner's account.
- **Safety rules in the script:**
  - It never uses sudo and never changes system settings or shell files.
  - Everything goes into `~/YUMI-Test/MAC1-<time>/`.
  - It **refuses to run** if YUMI data (`~/.yumi`) or a YUMI LaunchAgent already exists, or if port 18790 or 4873 is busy.
  - The TEST licence key is typed into a hidden prompt, used once, and the seat is freed at the end.
  - At the end it removes the background service, YUMI, its Node and `~/.yumi`. It keeps only the report.
- **Steps (same numbers as R51E where they match):**
  1. Preflight: Mac model, macOS version, time zone, registries.
  2. Private Node 24.22.1, fingerprint checked.
  3. YUMI 1.1.0 from npm (China mirror first in China), version.
  4. Licence activation.
  5. LaunchAgent install, start and answer time.
  6. Licence status, gateway status, dashboard page and app file.
  7. Terminal branding scan.
  8. Feishu/WhatsApp, ClawHub search and install, QQ and WeChat add-ons (time and source), Tavily settings, restart.
  9. `update --check` and the AI guard.
  10. **Update now** from 1.1.0 to a renumbered test copy (a local test registry, as in R51E), with the update log, version and licence afterwards.
  11. Start times: direct start, LaunchAgent restart, after a hard stop.
  12. Deactivate and clean up.
- **Report:** the owner pastes the output in the chat. It is saved in `evidence/mac/`.

### 7.4b MAC1 result (2 December 2026): 31/31 PASS

- **Mac:** the owner's MacBook Pro, Intel (x64). Evidence: `evidence/mac/MAC1-2026-12-02-summary.txt`; the full report with the INFO lines is requested.
- **The published 1.1.0 works on Mac without any change:**
  - install, licence, LaunchAgent, dashboard and terminal branding;
  - Feishu/WhatsApp, ClawHub, QQ and WeChat from the China mirror, Tavily;
  - **Update now** to a test version, with the licence kept;
  - macOS restarts YUMI after a crash;
  - deactivate and clean removal.
- **Mac is much faster than Windows:**

  | Step | Mac | Windows (R51E) |
  |---|---|---|
  | YUMI install | 37 s | 54 s |
  | QQ add-on | 38 s | 108 s |
  | WeChat add-on | 49 s | 132 s |
  | Update now | 161 s (old YUMI kept running, F1) | 120 s plus a 56 s restart |
  | Back after a crash | 23 s | — |

- **What the full report showed** (`evidence/mac/MAC1-2026-12-02-full.txt`; Mac: MacBookPro11,4, Intel i7-4770HQ, macOS 12.7.6, time zone Asia/Shanghai):
  - **F1, a real Mac bug: Update now did not stop YUMI.**
    - The update log says: "Refusing to stop LaunchAgent ai.openclaw.yumi from inside the same launchd service". The helper waited 2 minutes and installed anyway, then "Gateway service already running (pid 4925)": the old 1.1.0 process kept running with new files under it.
    - Test 19 passed only because it checks the installed version, not the running process.
    - Cause: the helper YUMI starts stays in YUMI's launchd coalition. This is the Mac form of the Windows job problem (R50E).
    - **Fixed in ebadbdb1 (M7):** on Mac the helper runs as its own one-time launchd job.
    - It takes effect from 1.1.1 on, because an update always runs the installed version's helper. That is fine: there are no Mac customers on 1.1.0.
    - MAC2 must check that the YUMI process really changed after Update now: a different process id, and the new version reported by the running YUMI.
  - **F2: the ClawHub plugin catalog was blocked** ("blocked URL fetch (official-external-plugin-catalog-feed) targetOrigin=https://clawhub.ai reason=… private/internal/special-use IP address").
    - On this Mac clawhub.ai resolves to a special-use address. Likely cause: a proxy tool in "fake IP" mode, which is common in China.
    - ClawHub search and install from the command line still worked.
    - **New item A8, checked:**
      - The catalog feed falls back to the catalog inside the package, so the dashboard still shows add-ons.
      - The bigger effect: with such a proxy, the AI's web page reading (web_fetch) and the browser tool are blocked the same way. The engine offers opt-in settings for exactly this ("fake-IP proxy compatibility such as Clash or Surge"): `tools.web.fetch.ssrfPolicy.allowRfc2544BenchmarkRange` and `browser.ssrfPolicy.allowRfc2544BenchmarkRange`. The range 198.18.0.0/15 is never a real public address.
      - **Owner decision Q5 (2 Dec): yes, and think of both cases (customers with and without a VPN).**
      - ✅ **Done in ad826f8c:** YUMI accepts 198.18.0.0/15 in DNS answers for all outgoing requests (web pages, browser, ClawHub, catalog).
        - Without such a VPN the range never appears, so nothing changes.
        - Still blocked: addresses typed into a link, home and office ranges (192.168…, 10…), the computer itself, cloud metadata, IPv6 private addresses, and a VPN answer mixed with a home address.
        - Tests cover both cases: 4 new tests, and the 88 network tests pass.
  - **F3: "gateway restart-loop breaker tripped: 3 unclean boots in 5 minutes"** suppressed channel auto-start. This was caused by the test's deliberate hard stops (crash test, kickstart, direct start), not a customer flow. Noted because after real repeated crashes QQ/WeChat would not start by themselves.
  - **F4: start-up on this 2015 Intel Mac: 20–24 s every start** (14 starts; direct start 24 s; "yumi gateway start" 34 s; restart after a crash 23 s; login-like restart 25 s). Windows takes 51–92 s.
  - **F5:** the AI guard said "Command Prompt" on Mac. Already fixed (M2).
  - **F6:** the update helper's npm installed 498 packages in 28 s from the test registry and the China mirror.
- **Apple Silicon (M1–M4) is not tested.** The owner's Mac is Intel.
- **Consequence:** the Mac work for 1.1.1 is the M-items plus the website Mac steps, not engine fixes. MAC2 then proves the customer path (website steps, `yumi onboard` Quick start with the background service).

### 7.5 After MAC1

- Fix the M-items and whatever MAC1 finds, on the same branch as the Windows fixes.
- **MAC2** = MAC1 with the 1.1.1 candidate, following the new Mac website steps exactly, including `yumi onboard` Quick start with the background task (A1).
- Mac is "supported" only when MAC2 passes. Until then the website does not offer Mac.
