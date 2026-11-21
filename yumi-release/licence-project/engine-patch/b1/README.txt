YUMI AI 1.1 - B1 kit: YUMI branding + English/Simplified-Chinese dashboard
===========================================================================

Run on a fresh copy of the YUMI engine source that already has the L2 licence patch:

    python3 apply-b1.py --source <source> --check     (verify only, changes nothing)
    python3 apply-b1.py --source <source>

Then build as usual with YUMI_CLI=1 YUMI_VERSION=<version> (pnpm run build; it also builds the dashboard).

What it changes
---------------
Dashboard (Control UI)
  - Languages: English (built in) + Simplified Chinese only. Every Chinese browser (also zh-TW/HK) gets 简体中文.
  - Display filter (ui/src/yumi/brand.ts): every visible text, tooltip and placeholder shows "YUMI AI" instead of
    the upstream name and `yumi <command>` instead of `openclaw <command>`; links to openclaw.ai / github.com/openclaw
    are hidden; "openclaw-control-ui" shows as "YUMI AI dashboard"; the build line shows "YUMI AI · engine <version>".
    Translations, settings hints, hard-coded labels and Gateway messages are all covered, in both languages.
AI instructions
  - Identity "running inside YUMI AI"; the model is told to call itself only YUMI AI and to answer in the user's
    language. Setup assistant ("Ask YUMI AI") persona, reviewers and voice layer renamed.
  - Every model request: remaining upstream name in prompts and tool descriptions -> YUMI AI, OpenClaw web links
    removed. Tool ids (e.g. the `openclaw` setup tool), config keys and file paths are never changed.
Terminal
  - YUMI AI sparkle + wordmark instead of the lobster/OPENCLAW art (also in the dashboard terminal);
    fixed tagline "Your AI, your way."; window title "YUMI AI" / "YUMI AI gateway".
  - Interactive terminal output is shown with YUMI AI (piped output, --json and log files unchanged).
  - No WSL2 advice on Windows; no "update status failed to initialize" warning at start.
Voice
  - Default wake words "yumi", "hey yumi"; a saved list equal to the old upstream defaults is replaced.

Kept on purpose: LICENSE / THIRD_PARTY_NOTICES / README credits ("built on the open-source OpenClaw project"),
internal ids, OPENCLAW_* settings names, the data folder and config file names.

Files: apply-b1.py (dashboard part + runner), b1_backend.py (backend edits), files/ (new source files).
