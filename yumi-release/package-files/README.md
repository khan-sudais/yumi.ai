# YUMI AI

Your AI, your way. YUMI AI is a personal AI assistant that runs on your own computer, with a `yumi` terminal command and a browser dashboard.

## Requirements

- Node.js 24 (LTS)
- Windows 10/11, macOS or Linux

## Install

    npm install -g yumi-ai

In mainland China (YUMI AI itself from the official server, everything else from the faster China mirror):

    npm install -g https://registry.npmjs.org/yumi-ai/-/yumi-ai-1.1.0.tgz --registry=https://registry.npmmirror.com

## Get started

    yumi gateway run      # start YUMI in this terminal
    yumi dashboard        # open the dashboard in your browser
    yumi gateway start    # run YUMI in the background
    yumi gateway status   # check YUMI
    yumi gateway stop     # stop the background YUMI

Your settings and data are stored in the `.yumi` folder in your home directory.

## Credits and license

YUMI AI is built on the open-source OpenClaw project. See `LICENSE` for the license and `THIRD_PARTY_NOTICES.md` for third-party notices.

## Activate YUMI AI

YUMI AI needs a licence key from your YUMI AI seller.

    yumi activate YUMI-XXXXX-XXXXX-XXXXX-XXXXX
    yumi licence            # show this computer's licence (works offline)
    yumi licence check      # ask the licence server now (after a renewal)

The dashboard also shows an activation box when YUMI AI is not activated. YUMI AI checks its licence about
once an hour and keeps working offline for a limited time. When a licence is suspended or ends, YUMI AI
stops answering and shows the reason; it starts again by itself after renewal.
