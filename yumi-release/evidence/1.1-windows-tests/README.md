# YUMI AI 1.1 — Windows test outputs (owner PC, Windows Sandbox, 21–24 Nov 2026)

Each file is a test run's output exactly as the owner pasted it in the chat. Licence keys show as `YUMI-<hidden>`; e-mail addresses and the owner's user folder are hidden. The scripts that produced them are in `yumi-release/test-scripts/`.

| File | Date | Build | Result | What it showed |
|---|---|---|---|---|
| R50.txt | 22 Nov | rc | 14/23 | First Windows run of the update system; many test-script mistakes |
| R50B.txt | 22 Nov | rc | — | Test mistake: the login token was not saved (every check says "token mismatch") |
| R50C-1/2.txt | 22 Nov | rc | 8/9 | Login token fixed |
| R50D.txt | 22 Nov | rc | 10/13 | Update now through the background task |
| R50E.txt | 22 Nov | rc | 8/13 | Task stop/start problems found |
| R51.txt | 22 Nov | build 1 | 25/28 | 1.0.0 → 1.1.0 upgrade OK; QQ add-on ran past npm's 300 s limit (npmjs.org from China) |
| R51B.txt | 23 Nov | build 1 | info | QQ 278 s from npmjs.org, China mirror 0.6 s → add-ons must use the mirror |
| R51C.txt | 23 Nov | build 2 | 28/28 | Update now worked but YUMI answered only after 393 s; add-ons still not from the mirror |
| R52.txt | 23 Nov | build 2 | info | Fixed ~3-minute wait after a hard stop (not task priority) |
| R52B.txt | 23 Nov | build 2 | info | Every early start step ~10× slower after a hard stop; not the lock files |
| R52C.txt | 23 Nov | build 2 | info | Computer idle, still slow → cause later found in code (dead-PID lookups, fixed ac382d01) |
| R51D.txt | 23 Nov | build 3 | 28/30 | Restart fix works (Update now 120 s); `yumi gateway start` after a hard stop 162 s |
| R51E.txt | 23 Nov | build 4 | **30/30** | **The 1.1.0 release file.** Mirror used for add-ons, restart after update 56 s, starts 53–92 s, `yumi gateway start` 145 s (info) |
| M1B-1/2.txt | 21 + 24 Nov | — | OK | China mirror serves the newest version (1.0.0, then 1.1.0) |

The owner's own customer-style test of the published 1.1.0 (25 Nov) is in `../1.1.0-user-sandbox-2026-11-25/`.
