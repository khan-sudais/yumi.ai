# YUMI AI licence system

**Chosen server: Hostinger web hosting → `php-server/` (PHP edition + admin panel).** User steps: `YUMI_Hostinger_Setup_Guide.md`.
The Node.js edition in `server/` + `deploy/setup-vps.sh` is the VPS backup plan. Both speak protocol v1; the same YUMI
module (`client/`) is tested against both.

    php-server/                  upload as-is to BOTH subdomain folders (licence + admin); setup runs once on admin
      index.php, .htaccess       front controller; app/ is never served
      app/                       bootstrap, crypto (sodium Ed25519, TOTP), db, status (signal), api, setup, admin, web, schema.sql
      assets/                    admin.css, admin.js, qrcode.js (MIT, Kazuhiko Arase)
    tests/php-e2e.test.mjs       25 tests: setup, admin panel, API, YUMI module (modes: MySQL 8 · TEST_DB_SOCKET=MariaDB · PHP_E2E_APACHE=1)


Design and decisions: `YUMI_AI_Licence_Admin_Plan.md` (v2). This folder is the code.

    server/                      licence API + admin tool (Node.js >= 20.6, MySQL 8)
      schema.sql                 tables, reason list, settings, audit triggers (load as MySQL root)
      db-users.sql               least-privilege users yumi_api / yumi_admin (no DELETE for anyone)
      src/app.mjs                HTTP API: POST /v1/activate, /v1/refresh, /v1/deactivate; GET /v1/health
      src/status.mjs             MySQL rows -> signed licence signal (the only place that decides)
      src/admin-lib.mjs          admin operations (also the reference for the future admin panel)
      admin.mjs                  admin command tool
      tools/new-signing-key.mjs  Ed25519 key pair (private stays on the VPS)
      .env.example               configuration
    client/src/yumi/licence/     YUMI side — copied into the engine as src/yumi/licence/ (L2)
      signal.ts                  signal format, Ed25519 verify, device key, request signing
      store.ts                   ~/.yumi/licence files (atomic writes, 0600, check lock)
      decide.ts                  offline decision: status, paid-until, offline limit, clock rollback
      manager.ts                 timers, check-in, activate, deactivate
      index.ts                   engine surface: startLicence(), assertLicenceAllowed(feature), licenceView()
      config.ts                  built-in server URL + public keys (filled for the real build)
    tests/e2e.test.mjs           33 end-to-end tests (real MySQL + real API + real module)

## Run the tests (Linux, local MySQL 8 as root via socket)

    cd server && npm install && cd ..
    node --import ./tests/register.mjs --test tests/e2e.test.mjs

The tests create and drop their own database `yumi_licence_test` and users `yumi_api_t` / `yumi_admin_t`.

## Protocol v1 in one paragraph

The device makes an Ed25519 key on activation and signs every request (`x-yumi-signature` over
`"YUMI-LIC-v1\n" + path + "\n" + body`). The server answers with a compact JWS (EdDSA, `kid`) whose payload
is the licence signal (see plan §3). The client accepts a signal only if the signature matches a built-in
public key, the nonce matches its request, and the device fingerprint is its own. `seq` must be echoed back
on the next check; mismatches are counted as possible copies (3 in 24 h → device removed, reason
`device_copied`). Unknown fields are ignored by both sides.

## Admin panel roles and safety (S2, PHP edition)

- Login: email + password. The main admin's authenticator code is asked only for risky actions (Settings,
  Admins, deleting logs); one code unlocks them for 15 minutes (`/unlock`, replay-protected).
- Roles (`admin_users.role`): `owner` = main admin (everything), `manager` = licences + show keys,
  `viewer` = read-only. Menu "Admins" (owner) adds/changes/removes admins; the last owner cannot be removed.
- Licence keys made from S2 on are stored encrypted (`licences.key_enc`, XSalsa20-Poly1305 with
  `yumi-private/keys/keyview.secret`, created on first use) and can be shown again ("Show key", logged).
  Older keys exist only as a fingerprint.
- Activity: the owner can delete entries older than 30/90/365 days or all; one `logs_deleted` entry stays.
- Paid-until changes (+30 days, +1 year, + days, set date, no end date) show a confirm page first.
- Existing databases upgrade themselves on the first admin request (`yumi_upgrade_schema`, settings
  `schema_version` = 2): adds the two columns only; existing admins become `owner`. The Node edition
  (VPS backup) has no web admin panel and is unchanged.

## YUMI AI updates (YUMI 1.1+)

Admin panel → Settings → "YUMI AI updates" (Node edition: `admin.mjs update <version> [--min V] [--notes-en T]
[--notes-zh T]`, `admin.mjs update off`). Saving asks npm for the version's file fingerprint (`dist.integrity`) and
refuses versions that are not on npm. The signal then carries `upd: {latest, integrity, min, notes_en, notes_zh}`.
YUMI 1.1+ shows "Update now" when `latest` is newer, and locks with "Update required" below `min`, but only after a
successful online check (an offline computer keeps working). The updater installs only a file with exactly the signed
fingerprint, from whichever registry (China mirror / npmjs.org) serves it fastest. YUMI 1.0 ignores `upd`; the server
keeps the token under 1.0's 4096-character limit (notes are dropped first, then the offer).

## Deploy to the VPS (L1-D)

Everything is done by `deploy/setup-vps.sh` (Ubuntu 24.04/26.04, as root):

    bash deploy/setup-vps.sh --domain licence.yumiservices.com --support "Email: …"

Order: read-only preflight (stops on port 80/443 conflicts, unexpected MySQL/MariaDB, custom Caddyfile, or
existing licences) → apt: mysql-server, nodejs, caddy → program to `/opt/yumi-licence` → **33 tests on the VPS**
→ database + least-privilege users with random passwords → signing key k1 in `/etc/yumi-licence/keys`
(reused on re-runs) → systemd service `yumi-licence-api` (hardened, localhost:8787) → Caddy HTTPS for the
domain → daily MySQL dump to `/var/backups/yumi-licence` (14 days) → report with the PUBLIC key.
`server/node_modules` is included in the zip, so the VPS needs no npm.

After setup, on the VPS: `yumi-admin list`, `yumi-admin create --email …`, `systemctl status yumi-licence-api`,
`journalctl -u yumi-licence-api`.
