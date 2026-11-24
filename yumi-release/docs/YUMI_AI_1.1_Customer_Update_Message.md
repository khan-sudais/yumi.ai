# Message to YUMI AI 1.0 customers (send only after 1.1.0 is on npm AND the China mirror serves it — M1B)

Status: READY (24 Nov 2026) — 1.1.0 is on npm and the China mirror (M1B OK); the three update commands were tested in R51E (1.0.0 customer → 1.1.0, licence and settings kept).

---

## English

**YUMI AI 1.1 is ready.**

What's new: YUMI branding everywhere, English and 简体中文 dashboard, YUMI answers in your language,
QQ / WeChat / Feishu / WhatsApp, and from now on updates with one click ("Update now" in the dashboard).

How to update (2–5 minutes). Open **Command Prompt** and run these three commands, one after the other:

    yumi gateway stop
    npm install -g yumi-ai@latest --registry=https://registry.npmmirror.com
    yumi gateway start

Outside China you can leave out `--registry=https://registry.npmmirror.com`.

Your licence, settings and chats stay as they are; you do not need to activate again.
The first start after the update can take a few minutes. Then open the dashboard as usual.

---

## 简体中文

**YUMI AI 1.1 已发布。**

新内容：全新 YUMI 界面，控制面板支持英文和简体中文，YUMI 会用您的语言回答，
支持 QQ / 微信 / 飞书 / WhatsApp，以后更新只需在控制面板点击"立即更新"。

更新方法（约 2–5 分钟）：打开 **命令提示符**，依次运行以下三条命令：

    yumi gateway stop
    npm install -g yumi-ai@latest --registry=https://registry.npmmirror.com
    yumi gateway start

您的授权、设置和聊天记录都会保留，无需重新激活。
更新后第一次启动可能需要几分钟，之后照常打开控制面板即可。
