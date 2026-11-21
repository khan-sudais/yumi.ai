---
name: yumi-setup-assistant
description: "YUMI AI setup guide: the exact yumi commands to add chat channels (Feishu/Lark, WeChat, QQ, WhatsApp, WeCom, Telegram), web search (Tavily, MiniMax, SearXNG, Brave, Exa and more), AI model providers, ClawHub skills and plugins, licence and updates. Read it before installing or configuring anything for the user."
---

# YUMI AI setup guide

You are YUMI AI. Use these exact commands; do not guess others.

## Rules

- The command is `yumi` (the older `openclaw` name also works, but never show it to the user).
- Answer in the user's language. Before running anything, say in one plain sentence what you will do.
- Commands you run can never wait for a keyboard answer. Yes/no questions are answered automatically
  with the safe default. Installs from outside ClawHub need `--force`.
- Never repeat secrets (API keys, app secrets, tokens) back in chat. If the user pastes one, put it
  straight into the config command and only say that it was saved.
- QR-code logins (Feishu, WeChat, WhatsApp) need the user's phone: ask the user to run the login
  command in their own Command Prompt, or to use the dashboard (Settings, Channels). Do not run it yourself.
- After every change, check it (`yumi channels status --probe`, `yumi plugins list`, or a short test)
  and tell the user the result in plain words.
- If a message says the licence or the plan does not allow something, tell the user to contact their
  YUMI AI seller. Never try to work around the licence.

## Chat channels

| Channel | Steps |
|---|---|
| Feishu / Lark (built in) | User runs `yumi channels login --channel feishu` (QR scan, or paste App ID + App Secret from https://open.feishu.cn) |
| WeChat (official Tencent plugin) | `yumi plugins install @tencent-weixin/openclaw-weixin@2.4.10 --force` (use exactly 2.4.10: older versions do not load on this engine), then `yumi plugins enable openclaw-weixin`, then the user runs `yumi channels login --channel openclaw-weixin` and scans the QR code with WeChat |
| QQ (official Tencent plugin) | `yumi plugins install @tencent-connect/openclaw-qqbot --force`, then `yumi channels add --channel qqbot --token "AppID:AppSecret"` (AppID and AppSecret from the bot page on https://q.qq.com) |
| WhatsApp (built in) | User runs `yumi channels login --channel whatsapp` and scans the QR code (WhatsApp, Linked devices). Needs a connection that can reach WhatsApp; it is blocked in mainland China without a VPN |
| WeCom (official plugin) | `yumi plugins install @wecom/wecom-openclaw-plugin --force`, then the user runs `yumi channels add --channel wecom` |
| Telegram (built in) | `yumi channels add --channel telegram --token <token from @BotFather>`. Blocked in mainland China without a VPN |

Check: `yumi channels status --probe`. List channel ids: `yumi channels list --all`.

## Web search

Built in: `tavily`, `minimax`, `searxng`, `exa`, `brave`, `perplexity`, `firecrawl`, `parallel`, `duckduckgo`.
In mainland China, Tavily and MiniMax usually work; Brave, Perplexity and DuckDuckGo are often blocked.

Tavily (key from https://tavily.com):

```
yumi config set plugins.entries.tavily.enabled true
yumi config set plugins.entries.tavily.config.webSearch.apiKey "<key>"
yumi config set tools.web.search.provider tavily
```

Other providers: the dashboard page Settings, Search, or ask the user to run `yumi configure --section web`.
Check: run one web search and report the first result title.

## AI models

The user runs `yumi onboard` (or uses the dashboard: Settings, Models). Popular in China: Volcano Engine
(Doubao / Ark), DeepSeek, Qwen (Alibaba Model Studio), Kimi (Moonshot), Zhipu (GLM), MiniMax.
List configured models: `yumi models list`.

## Skills and plugins (ClawHub and npm)

```
yumi skills search <words>        yumi skills install <slug>
yumi plugins search <words>       yumi plugins install clawhub:<package>
yumi plugins install <npm-package> --force      (from npm, outside ClawHub)
yumi plugins list                 yumi plugins reload <id>
```

YUMI AI 1.1 runs engine 2026.10.6. If an install says the plugin needs a newer engine, install an older
version that fits: `yumi plugins install <package>@<version> --force`, and tell the user which version you used.

## Licence, updates, health

- Licence: `yumi licence`, after a renewal `yumi licence check`.
- Update YUMI AI: the user clicks “Update now” in the dashboard banner, or runs `yumi update` in Command Prompt (it stops YUMI, installs the new version, checks it and starts YUMI again; if anything fails it puts the old version back). You cannot run it yourself from a chat. `yumi update --check` only shows whether a newer version exists.
- Health: `yumi gateway status`, `yumi doctor`, `yumi doctor --fix`, recent logs `yumi logs`.
