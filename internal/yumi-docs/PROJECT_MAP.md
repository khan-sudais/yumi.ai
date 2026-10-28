# YUMI AI — Project Map

Reviewed: 2026-10-28. Paths refer to the root of the `yumi.ai` repository. Check the current source before changing behavior.

## Project identity and current layout

- Main source: `C:\Users\sudai\Desktop\yumi.ai`
- Original working fork/backup: `C:\Users\sudai\Desktop\my-ai-assistant` — **do not alter when working on YUMI**.
- GitHub remote: `https://github.com/khan-sudais/yumi.ai.git` (private).
- Initial YUMI repo commit verified on GitHub: `b8622bc514cab12fb6ca02e0589ad4d94848f46e`.
- Initial codebase is a derivative of OpenClaw; preserve upstream MIT and third-party notices. Certain internal OpenClaw names remain for runtime compatibility, not as customer branding.

## Feature-to-code map

| Responsibility                          | Primary path(s)                                           | Status / caution                                                                                |
| --------------------------------------- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| YUMI CLI launcher and profile isolation | `yumi.mjs`                                                | Sets YUMI profile/state and Gateway port assumptions.                                           |
| CLI branding                            | `src/cli/cli-name.ts`                                     | Initial YUMI naming applied.                                                                    |
| CLI update command guard                | `src/cli/update-cli.ts`                                   | `yumi update` blocked in earlier local tests; add regression tests.                             |
| Gateway `update.run` guard              | `src/gateway/server-methods/update.ts`                    | Checks `OPENCLAW_PROFILE=yumi`; live unauthorized update path not yet regression-tested.        |
| Windows Gateway service naming          | `src/daemon/constants.ts`                                 | Planned YUMI service name distinct from original. Actual YUMI service not installed/tested.     |
| Service environment values              | `src/daemon/service-env.ts`                               | YUMI env flags propagated to service.                                                           |
| Shared theme definitions / branding     | `packages/gateway-protocol/src/theme.ts`                  | Default brand YUMI AI, neutral mark, dots, promotion disabled by default.                       |
| Browser title and initial page color    | `ui/index.html`                                           | Changed to YUMI.                                                                                |
| Web app manifest                        | `ui/public/manifest.webmanifest`                          | Changed name, colors and SVG icon.                                                              |
| Temporary SVG brand mark                | `ui/public/yumi-mark.svg`                                 | Final brand artwork still needed.                                                               |
| Sidebar brand rendering                 | `ui/src/components/app-sidebar-render.ts`                 | Conditional YUMI logo display; other custom theme icons preserved.                              |
| Community promotional component         | `ui/src/components/community-invite-card.ts`              | Original code remains; default feature off via branding.                                        |
| Sidebar framework                       | `ui/src/components/app-sidebar.ts`                        | Future navigation redesign.                                                                     |
| Base light/dark CSS tokens              | `ui/src/styles/base.css`                                  | Selected background, accent, hover, focus and primary tokens customized; further review needed. |
| Built-in theme controller               | `ui/src/app/theme.ts`                                     | Internal `claw` theme identifier retained for compatibility.                                    |
| Imported/custom theme normalization     | `ui/src/app/theme-palette.ts`                             | Not the main base-theme source.                                                                 |
| Theme catalog                           | `ui/src/app/theme-catalog.ts`                             | Can contain explicit theme overrides.                                                           |
| Updates screen controller               | `ui/src/pages/config/updates-page.ts`                     | Still wires `update.run`; replacement pending.                                                  |
| Updates screen rendering                | `ui/src/pages/config/updates.ts`                          | Still shows upstream channels and Update now; do not click.                                     |
| Update UI orchestration                 | `ui/src/app/overlays-updates.ts`                          | Verify all actionable paths during replacement.                                                 |
| Integrations and plugins                | `extensions/`                                             | Avoid mass renaming.                                                                            |
| Open-source notices                     | `LICENSE`, `THIRD_PARTY_NOTICES` and related source files | Must retain.                                                                                    |
| Internal developer documentation        | `internal/yumi-docs/`                                     | Never include in customer packages.                                                             |

## Development environment (Windows)

- Node.js known working: `24.22.1` in `%USERPROFILE%\Tools\node-v24.22.1-win-x64`
- pnpm known working: `12.15.0` at the same location
- In a fresh PowerShell session, prepend that directory to PATH:
  ```powershell
  $env:Path = "$HOME\Tools\node-v24.22.1-win-x64;$env:Path"
  ```
- Install dependencies: `pnpm.cmd install --frozen-lockfile`
- Full build: `pnpm.cmd build`
- Frontend build: `pnpm.cmd --dir ui build`
- CLI version: `node .\yumi.mjs --version`
- Frontend dev server: `pnpm.cmd --dir ui dev --host 127.0.0.1 --port 5178 --strictPort`
- Foreground Gateway: `node .\yumi.mjs gateway run --port 18790 --bind loopback`

## Local runtime isolation

| Instance                 | Network and state                                                                                                                  |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| Original OpenClaw        | Default Gateway port `18789`; preserve existing service.                                                                           |
| YUMI                     | Gateway port `18790`, loopback only; state `%USERPROFILE%\.openclaw-yumi` and config `%USERPROFILE%\.openclaw-yumi\openclaw.json`. |
| Vite frontend dev server | `http://127.0.0.1:5178/`; can be stopped independently.                                                                            |
| YUMI Gateway dashboard   | `http://127.0.0.1:18790/`; Gateway must be running.                                                                                |

**Secrets:** Never paste, commit, screenshot, or document the Gateway auth token. Do not store local state files under the Git repository.

## Product boundaries

YUMI commercial customer sign-in, license validation, device limits, billing, signing, release feeds, and server administration are **not implemented**. The proposed licensing control server belongs in a separately secured service; ordinary customer AI traffic should normally use their configured AI provider directly. Local, user-modifiable clients cannot guarantee unbypassable license controls.
