# YUMI AI — plan for the next version (1.1.1, then 1.2)

**As of:** 25 November 2026. **Branch for the work:** `yumi-1.1-next`, a new branch from `yumi-1.1`. `yumi-1.1` keeps the released 1.1.0; `main` and `release/1.0.0` stay at 1.0.0.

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
- **C6. Mac:** not tested yet.
- **C7. Licence server:**
  - The licence API also answers on admin.yumiservices.com (`/v1/health`). Decide whether to block `/v1` there.
  - The Node licence edition lacks the S2 features (the live server is PHP). Either freeze it or bring it level.
- **C8. AI-run add-on install from a chat ("install Tavily") was never tested end to end on Windows.** Tavily is built in; the AI should turn it on rather than download it.
- **C9. Kept for later at the owner's choice:** admin payments and customer front end, renaming the config file to `yumi.json`, the EXE installer (not in this track).

### D. Not bugs (for the record)

- **Licence keys made before S2 cannot be shown.** Only their fingerprint was stored. "Reset key" gives a new one that can be shown.
- **"Process was frozen ~259 s" is Windows Sandbox being paused,** not YUMI.
- **This cloud session cannot create GitHub releases or tags (403).** The owner does them on the GitHub web page.

## 3. Proposed versions

**1.1.1: small and safe, delivered as the first real "Update now"**
- **In:** A1 to A7, C5 (brand guard), B4, plus any of B1–B3 that is small.
- **Out:** anything that changes customer data or the settings layout.
- **Delivery:**
  1. Publish to npm.
  2. China mirror check (M1B).
  3. GitHub release by the owner.
  4. Website (only if commands change).
  5. Admin panel → YUMI AI updates → **Latest 1.1.1**, voluntary, no minimum.
  6. Customers see the banner and press Update now, or run `yumi update`.

**1.2: speed and platforms.** C1 Windows start-up, C2 add-on time, C3 names, C4, C6 Mac, C7, C8.

## 4. Test plan for 1.1.1

1. **Here (Linux):**
   - Unit tests for each fix: the onboard task install with the Windows path mocked, the timeout message EN/中文, the brand filter on boxes, the recommended list, China picture skip, the brand guard.
   - Full build and package with `yumi-release/build/yumi-package.sh`.
   - PHP e2e if the server changes.
2. **R53, the owner's Windows Sandbox, fresh.** It follows the **website exactly**, not a test shortcut:
   - Node → `npm install -g yumi-ai` (1.1.0 from npm) → activate → `yumi onboard` Quick start.
   - Then the background task is installed? Close the window, check that YUMI still answers, and check it after a task restart.
   - 1.1.0 → 1.1.1 through the admin-style offer on a test registry and **Update now** (as R51E steps 17–21). The customer who stayed on the foreground window gets the "install the task" offer.
   - Chat checks: "install Tavily" from the chat, and the AI-timeout message with an unreachable test provider.
   - The terminal has no empty "Security guide", aligned boxes, and the YUMI recommended list.
   - The npm 12 variant: install with npm 12 and check that the bundled plugins are present.
3. **Only after R53 passes:** the owner's go-ahead → publish (a P2-style block for 1.1.1).

## 5. Order of work (we can start now)

1. Owner decides Q1 (below).
2. Create `yumi-1.1-next` from `yumi-1.1` and set the version to 1.1.1.
3. A1 background task in Quick start, plus the offer for 1.1.0 customers who have no task.
4. A3 + C5: brand filter before layout, plus the build guard.
5. A2 timeout message, A4 recommended list, A6 China pictures.
6. A5 measure and fix `gateway start`; A7 npm 12 check (needs the owner's Sandbox once).
7. Build → R53 → fixes → publish with the owner's go-ahead.

## 6. Decisions for the owner

- **Q1.** Quick start installs the background task automatically, so YUMI keeps running and starts with Windows (**recommended**). The alternative is a separate website step `yumi gateway install`.
- **Q2.** 1.1.1 as a voluntary update through admin "Latest", with no minimum version (**recommended**).
- **Q3.** Is Mac needed for 1.2, or is it Windows only for now?
- **Q4.** Until 1.1.1: tell current customers in the message to keep the setup window open, or run `yumi gateway install` once? This has to be tested in the Sandbox first, so the recommendation is not to send it untested.
