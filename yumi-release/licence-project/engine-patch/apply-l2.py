#!/usr/bin/env python3
"""YUMI AI L2 engine patch: licence module + hooks + CLI + dashboard lock screen + RC2 source fix + RC4 help branding.

    python3 apply-l2.py --source <engine source root> [--check]

Every anchor is verified to occur exactly once BEFORE anything is changed (--check = verify only).
New files must not exist yet. Works on a fresh copy of the engine source; never on the original tree.
"""
import argparse
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))

NEW_FILES = {
    # licence module (identical to the tested yumi-licence/client sources)
    "licence/signal.ts": "src/yumi/licence/signal.ts",
    "licence/store.ts": "src/yumi/licence/store.ts",
    "licence/decide.ts": "src/yumi/licence/decide.ts",
    "licence/manager.ts": "src/yumi/licence/manager.ts",
    "licence/index.ts": "src/yumi/licence/index.ts",
    "licence/config.ts": "src/yumi/licence/config.ts",
    "licence/gates.ts": "src/yumi/licence/gates.ts",
    # engine glue
    "files/src/gateway/server-methods/yumi-licence.ts": "src/gateway/server-methods/yumi-licence.ts",
    "files/src/cli/program/register.yumi-licence.ts": "src/cli/program/register.yumi-licence.ts",
    "files/ui/src/components/yumi-licence-gate.ts": "ui/src/components/yumi-licence-gate.ts",
}

EDITS = [
    # 1. every agent run (chat, channels, automations) — same block shape as a before_agent_run hook
    ("src/agents/harness/before-agent-run.ts",
     'import { resolveBlockMessage } from "../../plugins/hook-decision-types.js";\n',
     'import { resolveBlockMessage } from "../../plugins/hook-decision-types.js";\n'
     'import { yumiLicenceAgentRunBlock } from "../../yumi/licence/gates.js";\n'),
    ("src/agents/harness/before-agent-run.ts",
     '): Promise<AgentRunBlock | undefined> {\n  if (!runner?.hasHooks("before_agent_run")) {\n',
     '): Promise<AgentRunBlock | undefined> {\n'
     '  // YUMI AI licence: no agent run while the licence is not active (or the feature is not in the plan).\n'
     '  const yumiBlock = yumiLicenceAgentRunBlock(context);\n'
     '  if (yumiBlock) {\n    return yumiBlock;\n  }\n'
     '  if (!runner?.hasHooks("before_agent_run")) {\n'),
    # 2. every model request (backstop for all AI use)
    ("src/agents/provider-transport-fetch.ts",
     '  return async (input, init) => {\n    let localServiceLease: ProviderLocalServiceLease | undefined;\n',
     '  return async (input, init) => {\n'
     '    // YUMI AI licence: refuse model requests while the licence is not active.\n'
     '    yumiLicenceAssertModelCall();\n'
     '    let localServiceLease: ProviderLocalServiceLease | undefined;\n'),
    # 3. inbound channel messages: silent while locked (contacts never see licence details)
    ("src/auto-reply/reply/dispatch-from-config.choose-route.ts",
     '  let takeover:\n    | { payload: ReplyPayload; deliveryId: string; recordProcessed: () => void }\n    | undefined;\n  if (\n    state.allowInboundHandlers &&\n',
     '  let takeover:\n    | { payload: ReplyPayload; deliveryId: string; recordProcessed: () => void }\n    | undefined;\n'
     '  // YUMI AI licence: channel messages are taken over silently while the licence is not active.\n'
     '  if (yumiLicenceShouldSilenceInbound(state.hookState.hookContext.channelId)) {\n'
     '    takeover = {\n      payload: {},\n      deliveryId: "yumi-licence",\n'
     '      recordProcessed: () => recordProcessed("completed", { reason: "yumi_licence_inactive" }),\n    };\n  }\n'
     '  if (\n    !takeover &&\n    state.allowInboundHandlers &&\n'),
    # 4. skill / plugin installs
    ("src/plugins/install-security-scan.runtime.ts",
     '}): Promise<InstallSecurityScanResult | undefined> {\n  const hookRunner = getGlobalHookRunner();\n  if (!hookRunner?.hasHooks("before_install")) {\n',
     '}): Promise<InstallSecurityScanResult | undefined> {\n'
     '  // YUMI AI licence: no skill/plugin installs while the licence is not active (or not in the plan).\n'
     '  const yumiInstallBlock = yumiLicenceInstallBlockReason();\n'
     '  if (yumiInstallBlock) {\n'
     '    params.logger.warn?.(`WARNING: ${params.installLabel} blocked: ${yumiInstallBlock}`);\n'
     '    return { blocked: { code: "security_scan_blocked", reason: yumiInstallBlock } };\n  }\n'
     '  const hookRunner = getGlobalHookRunner();\n  if (!hookRunner?.hasHooks("before_install")) {\n'),
    # 5. every AI tool call: licence + program files protected; nothing while locked
    ("src/agents/agent-tools.before-tool-call.policy.ts",
     '  const toolName = normalizeToolPolicyName(args.toolName || "tool");\n  const params = args.params;\n',
     '  const toolName = normalizeToolPolicyName(args.toolName || "tool");\n  const params = args.params;\n'
     '  // YUMI AI licence: protect licence + program files; no tools while locked. No approval can override.\n'
     '  const yumiToolBlock = yumiToolCallBlockReason(toolName, params);\n'
     '  if (yumiToolBlock) {\n'
     '    return { blocked: true, kind: "veto", deniedReason: "plugin-before-tool-call", reason: yumiToolBlock, params };\n  }\n'),
    # 6. gateway start: licence check-ins begin
    ("src/gateway/server.ts",
     '    const log = createSubsystemLogger("gateway");\n',
     '    const log = createSubsystemLogger("gateway");\n'
     '    const { startYumiLicence } = await import("../yumi/licence/gates.js");\n'
     '    startYumiLicence(log);\n'),
    # 7. dashboard methods
    ("src/gateway/methods/core-descriptors.ts",
     '] as const satisfies readonly CoreGatewayMethodSpecRow[];\n',
     '  // YUMI AI licence (dashboard lock screen)\n'
     '  ["yumi.licence.status", "yumi-licence", "operator.read", "2026.10"],\n'
     '  ["yumi.licence.check", "yumi-licence", "operator.read", "2026.10"],\n'
     '  ["yumi.licence.activate", "yumi-licence", "operator.admin", "2026.10", CONTROL_PLANE_WRITE],\n'
     '] as const satisfies readonly CoreGatewayMethodSpecRow[];\n'),
    ("src/gateway/server-methods/core-handlers.ts",
     '  agent: () => import("./agent.js").then((module) => module.agentHandlers),\n',
     '  agent: () => import("./agent.js").then((module) => module.agentHandlers),\n'
     '  "yumi-licence": () => import("./yumi-licence.js").then((module) => module.yumiLicenceHandlers),\n'),
    # 8. CLI: yumi activate / yumi licence
    ("src/cli/program/core-command-descriptors.ts",
     '  command("dashboard", "Open the Control UI with your current token", false),\n',
     '  command("dashboard", "Open the Control UI with your current token", false),\n'
     '  command("activate", "Activate YUMI AI on this computer with your licence key", false),\n'
     '  command("licence", "Show or check this computer\'s YUMI AI licence", true),\n'),
    ("src/cli/program/command-registry-core.ts",
     '  [\n    ["doctor", "triage", "dashboard", "reset", "uninstall"],\n',
     '  [\n    ["activate", "licence"],\n'
     '    async (program) =>\n'
     '      (await import("./register.yumi-licence.js")).registerYumiLicenceCommands(program),\n  ],\n'
     '  [\n    ["doctor", "triage", "dashboard", "reset", "uninstall"],\n'),
    # 9. dashboard lock screen
    ("ui/src/app/app-host.ts",
     'import type { PropertyValues } from "lit";\n',
     'import { html, type PropertyValues } from "lit";\n'
     '// YUMI AI licence screen: loaded after start-up so the first page load stays within its size budget.\n'
     'let yumiLicenceGateLoad: Promise<unknown> | undefined;\n'
     'const loadYumiLicenceGate = () => (yumiLicenceGateLoad ??= import("../components/yumi-licence-gate.ts"));\n'),
    ("ui/src/app/app-host.ts",
     '    return renderApplicationShell(this);\n',
     '    void loadYumiLicenceGate();\n'
     '    const yumiGateway = this.context?.gateway.snapshot;\n'
     '    return html`${renderApplicationShell(this)}<yumi-licence-gate\n'
     '      .client=${yumiGateway?.client ?? null}\n'
     '      .connected=${yumiGateway?.phase === "connected"}\n'
     '    ></yumi-licence-gate>`;\n'),
    # 10. RC2 source fix (was a dist patch): "(invalid)" only when the config is really invalid
    ("src/cli/daemon-cli/status.print.ts",
     '${config.valid ? "" : " (invalid)"}',
     '${config.valid === false ? " (invalid)" : ""}'),
    # 11. RC4 branding: no OpenClaw docs links; help examples say `yumi`
    ("src/cli/help-format.ts",
     'export function formatDocsHelp(path: string): string {\n',
     'export function formatDocsHelp(path: string): string {\n'
     '  if (process.env.YUMI_CLI === "1") {\n    return "";\n  }\n'),
    ("src/cli/help-format.ts",
     '      const formattedCommand = `  ${theme.command(command)}`;\n',
     '      const shown = process.env.YUMI_CLI === "1" ? command.replace(/^openclaw\\b/, "yumi") : command;\n'
     '      const formattedCommand = `  ${theme.command(shown)}`;\n'),
    ("packages/terminal-core/src/links.ts",
     '  return formatTerminalLink(label ?? url, url, {\n',
     '  // YUMI AI has no public docs site yet: point to the built-in help instead of OpenClaw\'s website.\n'
     '  if (globalThis.process?.env?.YUMI_CLI === "1" && url.startsWith(DOCS_ROOT)) {\n'
     '    return "yumi --help";\n  }\n'
     '  return formatTerminalLink(label ?? url, url, {\n'),
    # 13. RC4 branding: help "Usage:" lines say `yumi` in YUMI mode (display only; internal name unchanged)
    ("src/cli/run-main.ts",
     '  program.name("openclaw");\n',
     '  program.name(process.env.YUMI_CLI === "1" ? "yumi" : "openclaw");\n'),
    ("src/cli/program/help.ts",
     'const CLI_NAME_PATTERN = escapeRegExp(CLI_NAME);\n',
     'const SHOWN_CLI_NAME = process.env.YUMI_CLI === "1" ? "yumi" : CLI_NAME;\n'
     'const CLI_NAME_PATTERN = escapeRegExp(SHOWN_CLI_NAME);\n'),
    ("src/cli/program/help.ts",
     '    .name(CLI_NAME)\n    .description("")\n',
     '    .name(SHOWN_CLI_NAME)\n    .description("")\n'),
    # 12. RC4 branding: pre-rendered help pages are generated in YUMI mode when the build runs with YUMI_CLI=1
    ("scripts/write-cli-startup-metadata.ts",
     '    OPENCLAW_STATE_DIR: stateDir,\n  };\n  const config: OpenClawConfig = {\n',
     '    OPENCLAW_STATE_DIR: stateDir,\n'
     '    ...(process.env.YUMI_CLI ? { YUMI_CLI: process.env.YUMI_CLI, YUMI_VERSION: process.env.YUMI_VERSION ?? "" } : {}),\n'
     '  };\n  const config: OpenClawConfig = {\n'),
    ("src/cli/terminal-interactivity.ts",
     "Use an isolated dev gateway (openclaw gateway run --dev, or --profile <name> with a free port) for testing, or re-run with --force if you really mean it.",
     "Use an isolated dev gateway (yumi gateway run --dev, or --profile <name> with a free port) for testing, or re-run with --force if you really mean it."),
    ("src/cli/terminal-interactivity.ts",
     "Refusing to kill the operator's running gateway service from a non-interactive shell. Use an isolated dev gateway (openclaw gateway run --dev, or --profile <name> with a free port) for testing.",
     "Refusing to kill the operator's running gateway service from a non-interactive shell. Use an isolated dev gateway (yumi gateway run --dev, or --profile <name> with a free port) for testing."),
]

# Imports added to edited files (anchor = first line of the file's import block that must exist once).
IMPORTS = [
    ("src/agents/provider-transport-fetch.ts", "yumiLicenceAssertModelCall", "../yumi/licence/gates.js"),
    ("src/auto-reply/reply/dispatch-from-config.choose-route.ts", "yumiLicenceShouldSilenceInbound", "../../yumi/licence/gates.js"),
    ("src/plugins/install-security-scan.runtime.ts", "yumiLicenceInstallBlockReason", "../yumi/licence/gates.js"),
    ("src/agents/agent-tools.before-tool-call.policy.ts", "yumiToolCallBlockReason", "../yumi/licence/gates.js"),
]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--source", required=True)
    ap.add_argument("--check", action="store_true")
    a = ap.parse_args()
    src = os.path.abspath(a.source)
    problems = []

    for rel_from, rel_to in NEW_FILES.items():
        if not os.path.isfile(os.path.join(HERE, rel_from)):
            problems.append(f"patch file missing: {rel_from}")
        if os.path.exists(os.path.join(src, rel_to)):
            problems.append(f"already exists (use a fresh copy): {rel_to}")

    texts = {}
    already = set()
    for path, old, _new in EDITS:
        full = os.path.join(src, path)
        if path not in texts:
            if not os.path.isfile(full):
                problems.append(f"file missing: {path}")
                texts[path] = None
                continue
            texts[path] = open(full, encoding="utf-8").read()
        if texts[path] is not None:
            n = texts[path].count(old)
            if n == 0 and texts[path].count(_new) == 1:
                already.add((path, old))  # this change is already in the source (e.g. RC2 fix applied earlier)
            elif n != 1:
                problems.append(f"anchor found {n}x (need 1): {path}: {old.strip()[:70]!r}")
    for path, name, _mod in IMPORTS:
        full = os.path.join(src, path)
        t = texts.get(path) or (open(full, encoding="utf-8").read() if os.path.isfile(full) else None)
        if t is None:
            problems.append(f"file missing: {path}")
        elif not t.startswith(("import ", "//", "/*")) or "\nimport " not in "\n" + t:
            problems.append(f"no import block: {path}")
        elif name in t:
            problems.append(f"already patched: {path}")

    print(f"L2 patch check: {len(NEW_FILES)} new files, {len(EDITS)} edits, {len(IMPORTS)} imports")
    if problems:
        for p in problems:
            print(f"  [STOP] {p}")
        print("NOTHING CHANGED.")
        return 1
    for path, old in sorted(already):
        print(f"  [INFO] already present, skipped: {path}")
    print("  [OK] all anchors found exactly once; no new file exists yet")
    if a.check:
        return 0

    for rel_from, rel_to in NEW_FILES.items():
        dest = os.path.join(src, rel_to)
        os.makedirs(os.path.dirname(dest), exist_ok=True)
        shutil.copyfile(os.path.join(HERE, rel_from), dest)
    for path, old, new in EDITS:
        if (path, old) not in already:
            texts[path] = texts[path].replace(old, new, 1)
    for path, name, mod in IMPORTS:
        t = texts.get(path)
        if t is None:
            t = open(os.path.join(src, path), encoding="utf-8").read()
        # put the import after the last top-of-file import statement line that starts with `import `
        lines = t.split("\n")
        last = max(i for i, line in enumerate(lines[:400]) if line.startswith("import ") or line.startswith("} from "))
        lines.insert(last + 1, f'import {{ {name} }} from "{mod}";')
        texts[path] = "\n".join(lines)
    for path, t in texts.items():
        if t is not None:
            with open(os.path.join(src, path), "w", encoding="utf-8") as f:
                f.write(t)
    print(f"  [OK] applied: {len(NEW_FILES)} files copied, {len(EDITS)} edits, {len(IMPORTS)} imports")
    return 0


if __name__ == "__main__":
    sys.exit(main())
