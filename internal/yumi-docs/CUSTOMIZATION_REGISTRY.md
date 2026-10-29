# YUMI AI — Customization Registry

This file tracks **fork-specific edits that must survive upstream OpenClaw merges**. Review every entry before applying upstream changes. Paths are relative to the YUMI repository.

| Area                                   | YUMI-specific file(s)                                                 | Expected invariant                                                   | Regression check                                 |
| -------------------------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------ |
| Launcher                               | `yumi.mjs`                                                            | Uses YUMI profile, independent config/state and port                 | `node .\yumi.mjs --version`; inspect env.        |
| CLI identity                           | `src/cli/cli-name.ts` and related branding entry points               | User-facing name YUMI AI                                             | CLI smoke test.                                  |
| CLI update block                       | `src/cli/update-cli.ts`                                               | `yumi update` cannot install upstream                                | Automated test + manual dry-run only.            |
| Gateway update block                   | `src/gateway/server-methods/update.ts`                                | `update.run` rejected when YUMI profile active                       | Gateway method regression test (no real update). |
| Service separation                     | `src/daemon/constants.ts`, `src/daemon/service-env.ts`                | Never overwrite original OpenClaw Gateway service/config             | Windows service environment/name unit tests.     |
| Brand defaults                         | `packages/gateway-protocol/src/theme.ts`                              | YUMI default label/icon; community promotion disabled by default     | Theme resolver tests.                            |
| Browser metadata                       | `ui/index.html`, `ui/public/manifest.webmanifest`                     | No original product identity in browser/PWA                          | Build + DOM inspection.                          |
| Temporary logo                         | `ui/public/yumi-mark.svg`                                             | Current monogram used until final logo approved                      | SVG build and browser visual check.              |
| Sidebar logo                           | `ui/src/components/app-sidebar-render.ts`                             | YUMI brand image for default theme; plugin artwork still works       | Sidebar rendering tests.                         |
| UI colors                              | `ui/src/styles/base.css`                                              | Default colors align with navy/violet palette                        | Contrast tests + screenshots.                    |
| Release UI (pending)                   | `ui/src/pages/config/updates-page.ts`, `updates.ts`, related overlays | No upstream update button or channel changes available to YUMI users | UI and Gateway tests.                            |
| Customer installer exclusion (pending) | Packaging / builder manifests, scripts and tests                      | `internal/yumi-docs/` never shipped                                  | Inspect every final artifact.                    |

## Deliberate compatibility exceptions

- Internal DOM/custom-element names beginning `openclaw-` are **not** all customer-facing branding. Do not mass replace.
- Built-in theme identifier `claw` is retained for initialization/theme compatibility. Customize its visual tokens carefully.
- Internal package `name: "openclaw"` currently remains due to dependency and runtime lookup requirements. Avoid renaming until dependency graph and packaging tests support the change.
- Open-source license notices must remain intact.

## Upstream merge checklist

- Re-test CLI/Gateway update guards first.
- Verify service isolation, config paths, and port defaults.
- Inspect branding resolution and theme token differences.
- Check new update actions, auto-update jobs, links and release sources.
- Verify packaging rules still exclude internal docs, secrets and build logs.
- Run smoke tests on Windows and macOS before publishing.

## Phase 10: Sidebar and Welcome

- ui/src/components/app-sidebar-render.ts
  Added separate YUMI workspace identity above the agent card.

- ui/src/styles/layout.css
  Added YUMI sidebar branding styles.

- ui/src/pages/chat/components/chat-welcome.ts
  Customized welcome logo, heading, and agent description.

- Runtime configuration:
  gateway.controlUi.root points to dist/control-ui.
  This is a local YUMI configuration setting, not a committed secret.

## Default Agent Workspace Template

- docs/reference/templates/AGENTS.md
  Defines default YUMI application identity instructions.
  Maintains separation between platform, agent, and model provider.

- Existing user workspace AGENTS.md files remain untouched.
- Fresh workspace creation must be regression-tested before release.

## Phase 11 - First-Run YUMI Branding

- docs/reference/templates/BOOTSTRAP.md
  YUMI-branded first-run guidance.

- docs/reference/templates/IDENTITY.md
  Neutral avatar path example.

- Technical CLI and configuration identifiers remain unchanged.

## Phase 12 - Localization Customizations

Purpose: Present YUMI AI in English and Simplified Chinese
without changing OpenClaw backend compatibility.

Modified Control UI files:

- ui/src/i18n/locales/en.ts
- ui/src/i18n/locales/en-model-setup.ts
- ui/src/i18n/.i18n/zh-CN.tm.jsonl
- ui/src/i18n/.i18n/zh-CN.meta.json
- ui/src/i18n/.i18n/catalog-fallbacks.json
- ui/src/components/app-sidebar-render.ts
- ui/src/pages/chat/components/chat-welcome.ts
- ui/src/pages/config/updates-page.ts

Upstream merge notes:

- Preserve translation key namespace yumi.*
- Maintain placeholder compatibility.
- Respect the existing generated locale catalog pipeline.
- Recheck translation hashes when English text changes.
- Preserve existing language detection and preferences.
- Do not rename OpenClaw internal component or RPC names.
- Recheck raw-copy baseline when adding literal UI copy.
- Test the scoped zh-CN catalog and production UI build.
- Keep known secondary-language fallbacks documented.
- Review model-loading warning independently.
