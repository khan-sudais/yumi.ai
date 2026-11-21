# B1 backend edits (imported by apply-b1.py): AI instructions, model requests, terminal, voice wake words.
# Raw triple-quoted strings keep the TypeScript source exactly (backslashes, quotes, backticks).

NEW_FILES = {
    "files/src/yumi/brand-text.ts": "src/yumi/brand-text.ts",
    "files/src/yumi/terminal-brand-early.ts": "src/yumi/terminal-brand-early.ts",
}

UPSTREAM_MASCOT = r'''const MASCOT_ART = [
  " •●●:.        .:●●•",
  ":●●●●:        :●●●●:",
  ".●●●●:.:•●●•:.:●●●●.",
  " .●●●: •●●●●• :●●●.",
  " ..:••●●●●●●●●••:..",
  ".::••••●●●●●●••••::.",
  " . .:  •●●●●•  :. .",
  "    .  :●●●●:  .",
  "      .●●●●●●.",
  "       :••••:",
] as const;
// Claw tips with the pincer notch widened; swapping the top two rows in and
// out produces the "snip".
const MASCOT_OPEN_ROWS = ["•●•.:.        .:.•●•", ":●●●•:        :•●●●:"] as const;'''

YUMI_MASCOT = r'''const MASCOT_ART = [
  "         •          ",
  "        :●:         ",
  "        ●●●         ",
  "     .:●●●●●:.      ",
  " .:•●●●●●●●●●●●•:.  ",
  "     .:●●●●●:.      ",
  "        ●●●         ",
  "        :●:         ",
  "         •          ",
  "                    ",
] as const;
// YUMI AI sparkle: no claws to snip, so the open frame equals the closed one.
const MASCOT_OPEN_ROWS = ["         •          ", "        :●:         "] as const;'''

UPSTREAM_WORDMARK = r'''const WORDMARK_ART = [
  "█▀▀▀█ █▀▀▀█ █▀▀▀▀ █▄  █ █▀▀▀▀ █     █▀▀▀█ █   █",
  "█   █ █▀▀▀▀ █▀▀▀  █ ▀▄█ █     █     █▀▀▀█ █▄▀▄█",
  "▀▀▀▀▀ ▀     ▀▀▀▀▀ ▀   ▀ ▀▀▀▀▀ ▀▀▀▀▀ ▀   ▀ ▀   ▀",
] as const;'''

YUMI_WORDMARK = r'''const WORDMARK_ART = [
  "█   █ █   █ █▄ ▄█ ▀▀█▀▀   █▀▀▀█ ▀▀█▀▀            ",
  " ▀█▀  █   █ █ ▀ █   █     █▀▀▀█   █              ",
  "  ▀   ▀▀▀▀▀ ▀   ▀ ▀▀▀▀▀   ▀   ▀ ▀▀▀▀▀            ",
] as const;'''

INTRO_OLD_HEAD = r'''export function composeTerminalIntroBanner(): string {
  const headline = `\x1b[33mWelcome to the Claw.${RESET}`;
  const art = `\x1b[91m${TERMINAL_INTRO_ART.join("\r\n")}\r\n\r\n`;'''

INTRO_NEW_HEAD = r'''export function composeTerminalIntroBanner(): string {
  const headline = `\x1b[33mWelcome to YUMI AI.${RESET}`;
  const art = `\x1b[95m${YUMI_INTRO_ART.join("\r\n")}\r\n\r\n`;'''

INTRO_ART_ANCHOR = r'''// Always full art: open-time request.cols is the pre-fit boot grid (the client'''

INTRO_ART_NEW = r'''// YUMI AI sparkle shown instead of the upstream mascot.
const YUMI_INTRO_ART = [
  "              •",
  "             :●:",
  "             ●●●",
  "          .:●●●●●:.",
  "      .:•●●●●●●●●●●●•:.",
  "          .:●●●●●:.",
  "             ●●●",
  "             :●:",
  "              •",
] as const;

// Always full art: open-time request.cols is the pre-fit boot grid (the client'''

EDITS = [
    # ---------- AI instructions: the model meets YUMI AI ----------
    ("src/agents/system-prompt.ts",
     r'''    return ["You are a personal assistant running inside OpenClaw.", modelIdentityLine]''',
     r'''    return ["You are a personal assistant running inside YUMI AI.", modelIdentityLine]'''),
    ("src/agents/system-prompt.ts",
     r'''    const lines: PromptLine[] = [
      "You are a personal assistant running inside OpenClaw.",
      "",''',
     r'''    const lines: PromptLine[] = [
      "You are a personal assistant running inside YUMI AI.",
      "Your product is YUMI AI. Introduce yourself and this software only as YUMI AI. The `openclaw` tool is YUMI AI's built-in setup assistant; never show tool names to the user. Reply in the language the user writes in (Chinese in, Chinese out).",
      "",'''),
    ("src/cli/capability-cli/model.ts",
     r'''const LOCAL_MODEL_RUN_SYSTEM_PROMPT = "You are a personal assistant running inside OpenClaw.";''',
     r'''const LOCAL_MODEL_RUN_SYSTEM_PROMPT = "You are a personal assistant running inside YUMI AI.";'''),
    ("src/system-agent/assistant-prompts.ts",
     r'''  "You are OpenClaw, the system itself — caretaker of this machine's gateway, config, channels, and agents.",''',
     r'''  "You are YUMI AI's built-in setup assistant — caretaker of this machine's gateway, config, channels, and agents. Reply in the language the user writes in.",'''),
    ("src/system-agent/assistant-prompts.ts",
     r'''  "You are OpenClaw, the system agent: a small, tidy hermit crab that lives in the config shell.",''',
     r'''  "You are YUMI AI's built-in setup assistant. Reply in the language the user writes in (Chinese in, Chinese out).",''', "all"),
    ("src/system-agent/overview.ts",
     r'''"OpenClaw online. Little claws, typed tools."''',
     r'''"YUMI AI is online."'''),
    ("src/agents/exec-auto-reviewer.prompt.ts",
     r'''`You are OpenClaw's exec safety reviewer.''',
     r'''`You are YUMI AI's exec safety reviewer.'''),
    ("src/agents/exec-auto-reviewer.prompt.ts",
     r'''`You are OpenClaw's dashboard widget safety reviewer.''',
     r'''`You are YUMI AI's dashboard widget safety reviewer.'''),
    ("extensions/openai/realtime-quicksilver-instructions.ts",
     r'''`You are OpenClaw's realtime voice layer.''',
     r'''`You are YUMI AI's realtime voice layer.'''),
    # every model request: the remaining upstream name in prompts / tool descriptions -> YUMI AI (tool ids untouched)
    ("src/agents/provider-transport-fetch.ts",
     "    yumiLicenceAssertModelCall();\n",
     "    yumiLicenceAssertModelCall();\n    init = yumiBrandModelRequest(init);\n"),
    # ---------- terminal ----------
    ("src/entry.ts",
     'import process from "node:process";\nimport { fileURLToPath } from "node:url";\n',
     '// YUMI AI: terminal branding must load before every other module.\nimport "./yumi/terminal-brand-early.js";\nimport process from "node:process";\nimport { fileURLToPath } from "node:url";\n'),
    ("src/cli/claw-banner.ts",
     'return supportsDecorativeEmoji() && icon ? `${icon} OPENCLAW ${icon}` : "OPENCLAW";',
     'return supportsDecorativeEmoji() && icon ? `${icon} YUMI AI ${icon}` : "YUMI AI";'),
    ("src/cli/gateway-cli/run-loop.ts",
     '  if (process.title === "openclaw") {\n    process.title = "openclaw-gateway";\n  }\n',
     '  if (process.title === "openclaw") {\n    process.title = "openclaw-gateway";\n  }\n  setYumiTerminalTitle("YUMI AI gateway");\n'),
    ("src/cli/claw-banner.ts", UPSTREAM_MASCOT, YUMI_MASCOT),
    ("src/cli/claw-banner.ts", UPSTREAM_WORDMARK, YUMI_WORDMARK),
    ("src/cli/claw-banner.ts",
     "// Shared OpenClaw banner: the dot-matrix lobster mascot beside the OPENCLAW\n// wordmark,",
     "// Shared YUMI AI banner: the dot-matrix sparkle beside the YUMI AI\n// wordmark,"),
    ("src/gateway/terminal/intro-banner.ts", INTRO_OLD_HEAD, INTRO_NEW_HEAD),
    ("src/gateway/terminal/intro-banner.ts", INTRO_ART_ANCHOR, INTRO_ART_NEW),
    ("src/cli/tagline.ts",
     '  if (options.mode === "default") {\n    return DEFAULT_TAGLINE;\n  }\n',
     '  if (options.mode === "default") {\n    return DEFAULT_TAGLINE;\n  }\n  // YUMI AI: one fixed tagline instead of the upstream joke pool.\n  if (process.env.YUMI_UPSTREAM_TAGLINES !== "1") {\n    return "Your AI, your way.";\n  }\n'),
    ("src/commands/onboard.ts",
     '  if (process.platform === "win32") {\n    runtime.log(\n      [\n        "Windows detected - OpenClaw runs great on WSL2!",',
     '  // YUMI AI runs natively on Windows: no WSL2 advice.\n  if (process.platform === "win32" && process.env.YUMI_CLI !== "1") {\n    runtime.log(\n      [\n        "Windows detected - OpenClaw runs great on WSL2!",'),
    ("src/gateway/server-startup-update-check.ts",
     "            params.log.warn(`gateway update status failed to initialize: ${String(err)}`);",
     "            // YUMI AI: upstream updates are off (YUMI releases update YUMI); nothing to warn about.\n            void err;"),
    # ---------- voice wake words ----------
    ("src/infra/voicewake.ts",
     'const DEFAULT_TRIGGERS = ["openclaw", "claude", "computer"];',
     'const DEFAULT_TRIGGERS = ["yumi", "hey yumi"];\n// YUMI AI: a list still equal to the old upstream defaults is shown as the YUMI defaults.\nconst UPSTREAM_DEFAULT_TRIGGERS = ["openclaw", "claude", "computer"];'),
    ("src/infra/voicewake.ts",
     "  return {\n    triggers: sanitizeTriggers(state.value),\n    updatedAtMs: Math.max(0, state.updatedAtMs),\n  };",
     "  const saved = sanitizeTriggers(state.value);\n  const upstreamDefaults =\n    saved.length === UPSTREAM_DEFAULT_TRIGGERS.length &&\n    saved.every((w, i) => w.toLowerCase() === UPSTREAM_DEFAULT_TRIGGERS[i]);\n  return {\n    triggers: upstreamDefaults ? defaultVoiceWakeTriggers() : saved,\n    updatedAtMs: Math.max(0, state.updatedAtMs),\n  };"),
]

IMPORTS = [
    ("src/agents/provider-transport-fetch.ts", "yumiBrandModelRequest", "../yumi/brand-text.js"),
    ("src/cli/gateway-cli/run-loop.ts", "setYumiTerminalTitle", "../../yumi/brand-text.js"),
]
