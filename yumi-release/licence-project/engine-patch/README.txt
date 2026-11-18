YUMI AI L2 kit — licence system into the YUMI engine (RC4)

  apply-l2.py           checks every anchor first, then adds the licence module + 6 gates + dashboard
                        lock screen + `yumi activate` / `yumi licence` + RC2 fix + help branding
  licence/              YUMI licence module (server https://licence.yumiservices.com, keys k1 + k2)
  files/                engine glue: dashboard methods, CLI commands, dashboard lock screen
  rc4/rc4-build.sh      WSL build: copy R33 -> patch -> build -> RC4 stage from RC3 -> smoke -> pack

Tested by Claude on the 2026.10.6 engine: type checks (core + dashboard) 0 errors; engine tests
182 + 646 + 1163 passed around every touched area; real built YUMI end to end 10/10 (CLI) + 9/9
(gateway + dashboard in Chromium) with a local licence server and a fake model.
