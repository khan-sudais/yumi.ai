# YUMI AI server on Hostinger — setup guide (hPanel only, no commands)

**Date:** 17 Nov 2026 · **Upload file:** `YUMI-Server-Hosting-2026-11-17.zip` (SHA256 `7857e8d4d5296e681c05740bc3622f4f140528d70eb3d7af933e295db14bc031`)
**Result:** `https://admin.yumiservices.com` = your admin panel · `https://licence.yumiservices.com` = the address YUMI talks to.

---

## Which way? → Hostinger web hosting (hPanel)

| | **A. Web hosting + hPanel (chosen)** | B. VPS (backup plan) |
|---|---|---|
| How you set it up | clicks in hPanel + upload one zip | terminal script |
| Database | MySQL from hPanel → Databases | MySQL installed by script |
| Admin panel | included (same zip) | included later |
| HTTPS | free SSL from hPanel | automatic (Caddy) |
| Maintenance | Hostinger does it | you update Ubuntu |
| Tested | 25/25 tests (MySQL 8, MariaDB 10.11, Apache with the shipped `.htaccess`) | 33/33 tests |

YUMI does not care which one is used: both speak the same signed licence signal. If hosting ever becomes too small, the same data moves to the VPS.

---

## Step 1 — PHP version and extensions (1 minute)

hPanel → **Websites** → yumiservices.com → **Dashboard** → in the left menu search **PHP Configuration**:
1. **PHP version:** choose **8.2** or **8.3** → Save.
2. **PHP extensions** tab: make sure **sodium**, **pdo_mysql** and **mbstring** are ticked → Save.

## Step 2 — Two subdomains (2 minutes)

> If you added a DNS record called **`licence`** for the VPS earlier, **delete it first** (hPanel → Domains → yumiservices.com → DNS / Nameservers → DNS records). hPanel creates the right records by itself.

hPanel → **Websites** → yumiservices.com → **Dashboard** → **Domains** → **Subdomains**:
1. Name **`admin`** → change the folder to a **new** folder **`public_html/yumi-admin`** (your website already has an `admin` folder — do not use or touch it) → **Create**.
   If `admin.yumiservices.com` is already in use, use the name **`panel`** instead (panel.yumiservices.com) — the admin panel works on any name.
2. Name **`licence`** → keep the default folder (`public_html/licence`) → **Create**.

If hPanel asks whether to make the subdomain a separate website or part of yumiservices.com, either works; part of the existing website is simplest.

**SSL:** hPanel → **Security → SSL**. Both `admin.yumiservices.com` and `licence.yumiservices.com` must show **Active**. If not, click **Install SSL** for each. New subdomains can take a few minutes, occasionally longer.

## Step 3 — Database (2 minutes)

hPanel → **Databases → Management** (MySQL Databases) → **Create a new database**:
- Database name: `yumi` → hPanel shows the full name, e.g. `u123456789_yumi`
- Username: `yumi` → full name, e.g. `u123456789_yumi`
- Password: use the **Generate** button → copy it somewhere private

Keep these three values for Step 5. **Never paste them in chat.**

## Step 4 — Upload the same zip into both folders (3 minutes)

hPanel → **Files → File Manager**:
1. Open **`public_html/yumi-admin`** → **Upload** `YUMI-Server-Hosting-2026-11-17.zip` → right-click it → **Extract** → extract **here** (into `public_html/yumi-admin` itself) → delete the zip.
   You should now see `index.php`, `.htaccess`, `app`, `assets` **directly** inside `public_html/yumi-admin`. (If they are inside an extra sub-folder, move them up one level.)
2. Do the same in **`public_html/licence`**.
3. If either folder has a Hostinger placeholder file such as `default.php`, you can delete it.

## Step 5 — Setup page (3 minutes)

Open **https://admin.yumiservices.com** — the **YUMI AI server — setup** page appears.
1. All checks must show ✔ (if one shows ✖, it says what to change, usually Step 1).
2. Fill in:
   - Database name / user / password from Step 3.
   - **Your admin email** and a **password of 12+ characters**.
   - Support text: `Email: Robert.ho@foxmail.com` (customers see this when YUMI is locked; changeable later in Settings).
3. Click **Set up**.
4. **2-step verification:** install **Google Authenticator** or **Microsoft Authenticator** on your phone → scan the QR code → type the 6-digit code → **Confirm**.
5. You see **Setup complete ✔** with a line `k1 …` (the public key). That line is safe to share; send it to Claude.

The setup page disappears after this. It cannot be run again.

## Step 6 — Check the licence address (10 seconds)

Open **https://licence.yumiservices.com/v1/health** → it must show `{"ok":true,"time":…}`.

## Step 7 — Two backups (2 minutes, important)

1. **Private folder:** File Manager → go **up** from `public_html` until you see the folder **`yumi-private`** (it is outside the website on purpose) → right-click → **Compress** → download the zip → keep it **offline** (USB). It contains the database password and the secret signing key. Delete the compressed copy from the server afterwards.
2. **Backup key:** admin panel → **Settings** → **Create backup key (download)** → save the file offline too. It is created once and is **not** kept on the server.

Then send Claude the two **public** lines shown in Settings (`k1 …` and `k2 …`). They are safe to share and go into the YUMI build.

---

## Using the admin panel

| You want to… | Where |
|---|---|
| Sell / give a licence | **New licence** → email, plan name, computers allowed, days or end date → **Create** → copy the key shown (shown once) and send it to the customer |
| Stop a customer | open the licence → **On / off** → Suspended or Blocked + reason + optional own message → **Apply** |
| Start again | **On / off** → On (active) → **Apply** |
| Give another month | **Paid until** → **+ 30 days** (or + 1 year, or set a date, or no end date) |
| More / fewer computers | **Limits** → Computers allowed → **Save limits** |
| Remove one computer | **Computers** → **Remove** (choose a reason) |
| Turn parts off for a plan | **Plan switches** (chat, channels, automations, skills) |
| Key was leaked | **Make a new key** (computers already active keep working) |
| See what happened | **Activity** (every admin change, activation, copy warning, login) |
| Change texts customers see | **Settings → Reasons** and **Support contact**; set your time zone (e.g. `Asia/Shanghai`) |

**When it takes effect:** YUMI checks in every 60 minutes while working (you can change this per licence) and every 5 minutes while stopped. So **stop ≤ 60 min, start again ≤ 5 min**, with no restart for the customer. Paid-until dates stop YUMI on time even without internet.

---

## If something goes wrong

| You see | Do this |
|---|---|
| Setup check ✖ sodium / pdo_mysql / mbstring | Step 1 → tick the extension → Save → reload |
| "needs PHP 8.1 or newer" | Step 1 → choose PHP 8.2/8.3 |
| "Could not connect to the database" | use the **full** names with the `u123…_` prefix; re-check the password (hPanel → Databases → change password if needed) |
| Hostinger default page instead of setup | files are in a sub-folder → move `index.php`, `.htaccess`, `app`, `assets` up into `public_html/yumi-admin` |
| "You opened the licence address" | run setup on **admin.yumiservices.com**, not licence |
| Browser says "not secure" | Step 2 → SSL → Install SSL for that subdomain, wait a few minutes |
| `/v1/health` shows not_installed | do Step 5 first; make sure the zip is also extracted in `public_html/licence` |
| Locked out of the panel (5 wrong tries) | wait 15 minutes |
| Lost your phone | ask Claude; the 2-step reset needs File Manager/phpMyAdmin access |

Do not turn on Hostinger CDN / "bot protection" for `licence.yumiservices.com`: YUMI is not a web browser and would be blocked.
