# YUMI AI — Licence, Stop/Start & Admin Plan (v2)

**Date:** 17 Nov 2026 · **Replaces:** plan v1 (same file name) · **Base:** RC3 (locked)
**Status (v2.1):** server **chosen = Hostinger web hosting (hPanel, PHP + MySQL)**. PHP licence server **+ admin panel built and tested (25/25 on MySQL 8, MariaDB 10.11 and Apache with `.htaccess`)**; YUMI licence module tested against it. Not yet uploaded, not yet inside YUMI.
**Files:** upload zip `YUMI-Server-Hosting-2026-11-17.zip` + steps in `YUMI_Hostinger_Setup_Guide.md`; whole project `YUMI-Licence-Project-2026-11-17.zip` (keep it; Claude's workspace is temporary).
**Companion:** `YUMI_AI_Handoff_2026-11-17.md` (engine/package state).

---

## 1. Decisions (17 Nov 2026)

| Topic | Decision |
|---|---|
| Server | **Hostinger web hosting (hPanel)**: PHP licence API + admin panel + MySQL, on subdomains `licence.` and `admin.yumiservices.com`. The VPS (Node.js edition, script ready) is the backup plan |
| Admin panel | **Built (17 Nov)**: login with password + 2-step code, licences, on/off with reasons, paid-until, devices, plan switches, new key, settings, reasons, activity, backup key |
| Controlled from admin | on/off (active / suspended / blocked) · reason (drop-down) + own message · devices allowed · paid-until date · offline hours · check interval · remove one computer · plan switches (chat / channels / automations / skills) |
| Payments & prices (per device / month …) | **Later, server-only.** A payment only changes `paid_until` / `status` in MySQL. YUMI never needs an update for it |
| YUMI side | Built **now**. Understands only the signed licence signal (§3), which is frozen |
| Release | The licence check ships in the **first** public version (a version without it can never be stopped) |

---

## 2. How it fits together

    Customer PC (YUMI)                                Your VPS
    ┌─────────────────────────────────┐  HTTPS      ┌──────────────────────────────────────────────┐
    │ YUMI gateway                    │ ──────────► │ Caddy (HTTPS) → Licence API (Node.js)         │
    │  licence module (~/.yumi/licence)│ ◄────────── │   signs answers with the PRIVATE key (VPS only)│
    │   • device key (made on PC)     │  signed     │ MySQL: customers, licences, devices,          │
    │   • last signed signal          │  signal     │        reasons, settings, audit_log           │
    │   • public key built into YUMI  │             │ Admin tool now / admin panel later → MySQL    │
    └─────────────────────────────────┘             └──────────────────────────────────────────────┘

MySQL is never reachable from the internet (local socket only). The admin panel only edits MySQL. The licence API is the only thing that signs.

---

## 3. The licence signal (protocol v1 — frozen)

Every answer from the server is one Ed25519-signed JSON. YUMI holds only the **public** key, so nobody can create or change a signal: not the customer, not YUMI's AI, not a fake server.

| Field | Meaning | Set from (admin) |
|---|---|---|
| `status` | `active` · `suspended` · `blocked` · `expired` · `device_removed` | on/off switch, paid-until, device removal |
| `reason_code`, `message` | why, exactly as chosen/typed in admin | reason drop-down + custom text |
| `support` | how to reach you | settings → support_contact |
| `paid_until` | YUMI stops **by itself** at this time, even offline (empty = no end) | paid-until date |
| `offline_until` | if YUMI can't reach the server until then, it stops (default 72 h after each check) | offline hours per licence |
| `check_every` / `check_every_locked` | how often YUMI checks in (default 60 min / 5 min) | per licence / settings |
| `features` | chat · channels · automations · skills on/off | plan switches |
| `plan`, `devices_allowed` | shown to the customer | plan name, devices |
| `lic`, `dev`, `dfp`, `seq`, `nonce`, `iat` | identity, copy detection, replay protection, server time | automatic |

**Future-proof:** YUMI ignores fields it doesn't know. Prices, payment providers and plan rules stay on the server and can change at any time.

---

## 4. What YUMI does with it

### 4.1 When YUMI talks to the server
- 2 seconds after the gateway starts;
- every **60 min** while active (±10 % so customers don't all call at once). Changeable per licence, 5 min–24 h;
- every **5 min** while locked or offline. **Unblock or renewal works within about 5 min, with no restart;**
- immediately when the customer clicks "Check again" or activates;
- **so when you block:** it takes effect at the next check (≤ 60 min, or set a shorter check for that customer).

Each check is about 1 KB. 1,000 customers come to about 24,000 tiny requests a day, which is easy for a small VPS.

### 4.2 The month you give, and offline
- The signal carries `paid_until`. YUMI saves it and looks at it every 30 s. **On that date it stops by itself, with no internet needed** (tested).
- When a new signal arrives, YUMI applies it at once. Renewed → starts. Blocked → stops, even if paid-until is later.
- If YUMI can't reach the server, it keeps working with a "Working offline until …" banner, then stops after the offline hours (default 72 h). Unplugging the internet therefore doesn't avoid a block.
- If the PC clock is moved back, YUMI notices and stops until an online check corrects the time (tested).

### 4.3 What "stopped" means
New chat messages and agent turns are refused. Running turns are cancelled. Messaging channels stop. Automations don't run. Skill and plugin installs are refused. The gateway itself keeps running, so it can switch back on automatically.

### 4.4 Where the customer sees it

| Place | What is shown |
|---|---|
| **Dashboard** | full lock page: title + **your reason text** + date + support contact + "Check again" button + "Enter licence key" box. While active: banner "plan ends on …" (last 7 days) or "Working offline until …" |
| **Terminal** | `yumi licence status` (full details), plus one line in `yumi gateway status` and at gateway start |
| **Chat (dashboard / CLI)** | a message to the owner instead of an AI answer: "YUMI AI is suspended. *your reason*" |
| **WhatsApp / Telegram …** | channels go quiet. The customer's contacts don't see the reason (privacy); the owner sees it in the dashboard |

| Code | Title shown | When |
|---|---|---|
| `not_activated` | Activate YUMI AI | no licence yet |
| `suspended` / `blocked` | YUMI AI is suspended / blocked + your reason | you switched it off |
| `expired` | Your YUMI AI plan has ended | paid-until passed (works offline) |
| `device_removed` | This computer was removed from your licence | you removed it, or a copied install was detected |
| `offline_too_long` | Licence check needed | no contact for the offline hours |
| `clock_changed` | Check your computer's date and time | clock moved back |
| `invalid` | Licence data problem | licence files edited or damaged |
| `expiring_soon` / `offline` | banner only (YUMI still works) | ≤ 7 days left / server not reachable |

---

## 5. Protection

### 5.1 Attacks tested (all pass)

| Attempt | Result |
|---|---|
| Edit the saved licence (e.g. change paid-until) | signature breaks → locked; the next real check repairs it |
| Fake server signing "always active" | rejected (wrong key); nothing unlocked |
| Replay an old "active" answer after being blocked | rejected (nonce); the real "blocked" wins |
| Swap the device key file | locked |
| Copy the whole licence folder to another PC | detected within a few checks → both copies stop (`device_copied`); you can restore the real one |
| Move the clock back | locked until online |
| Unplug the internet | works until the offline limit, then locked |
| Guess licence keys | 10 wrong keys → that address is blocked for 1 hour; keys are 100-bit random |
| YUMI built without the real public key | locked (fails closed) |
| Two YUMI processes checking at once | no false "copy" alarm |

### 5.2 Changing YUMI's code — the honest part
On their own PC, anyone can edit JavaScript; that's true of every desktop app. Defences, built in L2:
1. The licence module is compiled **inside** YUMI's main code. There is no switch, config entry or environment variable that turns it off, and missing or broken licence code means locked.
2. YUMI reports a fingerprint of its own code at each check. The admin panel shows a "modified installation" warning, and you decide.
3. YUMI's AI cannot edit YUMI's install folder (§5.3).
4. The only unbreakable lever is value on your server: paid features that run there stop instantly when you block. This is optional, for later.

### 5.3 YUMI's own AI
- Enforced **in code**, not by asking the AI. The engine already has a "trusted tool policy" step that runs **before any approval** and can block a tool call outright (found in the engine source: `agents/agent-tools.before-tool-call.policy.ts`, which receives the tool name, parameters and the file paths involved).
- L2 adds a built-in YUMI policy there: any file or command tool touching `~/.yumi/licence/**` or YUMI's install folder is refused, and approvals cannot override it. If the AI can't read the files, it can't show them in chat. The files hold no secret that unlocks anything anyway.
- Plus one line in YUMI's AI facts: licence files and YUMI's own code are off-limits. This is courtesy only; the code enforces it.

### 5.4 Server side
- MySQL users with **least privilege**:
  - the API can only update devices and write history;
  - the admin user can't delete anything;
  - **nobody** has DELETE (tested).
- **Every change is recorded** in `audit_log`: who, when, before and after. On the VPS edition, MySQL triggers also catch hand edits in phpMyAdmin. Shared hosting doesn't allow triggers, so the hosting edition records every admin-panel and YUMI action itself (tested); avoid hand edits in phpMyAdmin there.
- **Hosting edition extras:** the admin panel answers only on the admin address (the licence address can't even show a login page); HTTPS forced; password + 2-step code (Google/Microsoft Authenticator); 5 wrong tries → 15 min lock; every form protected against forgery; secrets in `yumi-private` outside the website; the backup key's secret is never stored on the server.
- Licence keys are stored only as a hash. The private signing key lives only on the VPS, with a second backup key kept offline (needed if the VPS is ever lost).
- Rate limits, a request size limit, HTTPS only (YUMI refuses plain http), and MySQL is not exposed to the internet.

---

## 6. Admin control

**What the admin panel (later) edits** is just these columns, so a basic front end on MySQL is enough:

| Admin action | MySQL change |
|---|---|
| Turn off / on | `licences.status` = suspended / blocked / active |
| Reason + message | `licences.reason_code` (from `reasons`) + `licences.message` |
| Devices allowed | `licences.devices_allowed` |
| Give a month / renew | `licences.paid_until` |
| Offline hours / check interval | `licences.offline_grace_hours` / `check_every_minutes` |
| Plan switches | `licences.features` e.g. `{"channels": false}` |
| Remove one computer | `devices.status` = removed (+ reason) |
| Support text | `settings.support_contact` |

The panel must use the `yumi_admin` MySQL user (not root) and have a login with 2-factor.

**Admin tool now** (on the VPS): `node --env-file=.env admin.mjs <command>`

| Command | Does |
|---|---|
| `create --email E --devices 2 --days 30` | new licence (prints the key once) |
| `suspend <ref> --reason payment_overdue` | stop (temporary) |
| `block <ref> --reason other --message "…"` | stop (permanent) |
| `allow <ref>` | start again |
| `extend <ref> --days 30` · `until <ref> 2027-01-31` | paid-until |
| `devices <ref> 3` · `grace <ref> 72` · `check <ref> 60` | limits and timing |
| `features <ref> channels=off` | plan switches |
| `show <ref>` · `list` · `audit <ref>` · `reasons` | look up |
| `device-remove <dev_id>` · `device-restore <dev_id>` | one computer |

`<ref>` = licence id, customer email, or licence key.

---

## 7. Built so far (L1)

| Part | Files | Proof |
|---|---|---|
| MySQL schema (tables, reasons list, settings, audit triggers) | `server/schema.sql`, `server/db-users.sql` | loaded into MySQL 8.0.46 |
| Licence API (activate / refresh / deactivate / health) | `server/src/*.mjs` (1 dependency: mysql2) | 33/33 end-to-end tests, run 3× |
| Admin tool | `server/admin.mjs`, `server/src/admin-lib.mjs` | used by the tests |
| Signing key tool | `server/tools/new-signing-key.mjs` | — |
| **YUMI licence module** (goes into the engine as `src/yumi/licence/`) | `client/src/yumi/licence/*.ts` | same 33 tests; strict TypeScript, 0 errors |

---

## 8. Phases

| Phase | Work | Status |
|---|---|---|
| L0 | decisions | ✅ (VPS + MySQL, admin later, payments later) |
| L1 | licence server + YUMI module + tests | ✅ built and tested in Claude's workspace |
| **L1-D** | **hosting setup** by you in hPanel (guide: `YUMI_Hostinger_Setup_Guide.md`, ~15 min) → send Claude the public keys `k1`/`k2` → live check from your PC | ⏭ next |
| L2 | put the module into YUMI, plus RC4 branding, in one rebuild:<br>• gateway start + 4 gates (chat, channels, automations, skill installs)<br>• `yumi activate`, `yumi licence status/check/deactivate`<br>• dashboard lock page and banners<br>• AI guard policy<br>• code fingerprint<br>• the real public key | after L1-D |
| L3 | Windows tests (isolated + Sandbox): activate, block/unblock without restart, offline, clock, copy, AI asked to unlock | after L2 |
| L4 | payments (checkout → automatic licence) | later |
| L5 | admin panel front end | ✅ built early (hosting edition) |
| L6 | final review and publish 1.0.0 | last |

---

## 9. Server facts (given 17 Nov)

| Item | Value |
|---|---|
| Backup plan: VPS | Hostinger, outside China, IP 179.197.243.56, Ubuntu 26.04.1 LTS — Node.js edition ready (`deploy/setup-vps.sh`), not used now |
| Licence API address (built into every YUMI — never change it) | **https://licence.yumiservices.com** (Hostinger web hosting, folder `public_html/licence`; no manual DNS record) |
| Admin panel address | https://admin.yumiservices.com (Hostinger web hosting, folder `public_html/admin`) |
| Support text shown to locked customers | `Email: Robert.ho@foxmail.com` |

---

## 10. Notes
- **Data stored per computer:** computer name, OS, YUMI version, last IP, last check time. Mention this in your privacy policy (China PIPL / EU GDPR, depending on customers).
- OpenClaw's MIT licence notice must stay in the package. YUMI's own additions can carry your own terms; have a lawyer check the customer terms. This plan is not legal advice.
- Never put the signing key, MySQL passwords or admin logins in YUMI, the dashboard, or chat.
