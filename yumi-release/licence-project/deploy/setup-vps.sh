#!/usr/bin/env bash
# YUMI AI licence server — one-step VPS setup (Ubuntu 24.04/26.04, run as root).
#   bash setup-vps.sh --domain licence.example.com --support "Email: support@example.com"
#
# Safe by design:
#   * read-only preflight first; stops (changes nothing) if ports 80/443 belong to another web server,
#     if MySQL/MariaDB is set up in an unexpected way, or if real licences already exist;
#   * runs the 33 automated tests on THIS server before creating the real database;
#   * never prints passwords or the private signing key; secrets live only in /etc/yumi-licence (root);
#   * re-runnable until the first real licence is created (it reuses an existing signing key).
set -Eeuo pipefail

DOMAIN=""
SUPPORT=""
while [ $# -gt 0 ]; do
  case "$1" in
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --support) SUPPORT="${2:-}"; shift 2 ;;
    *) echo "unknown option: $1"; exit 2 ;;
  esac
done

TEST_MODE="${YUMI_SETUP_TEST:-0}"          # 1 = workspace test (no apt/systemd/caddy)
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP=/opt/yumi-licence
ETC=/etc/yumi-licence
DB=yumi_licence
SVC=yumi-licence-api
SVC_USER=yumi-licence
PORT=8787
SOCK=/var/run/mysqld/mysqld.sock
TS="$(date -u +%Y%m%d-%H%M%S)"
LOG="/root/yumi-licence-setup-$TS.log"
umask 077
exec > >(tee -a "$LOG") 2>&1

RESULT=()
ok()   { echo "  [OK]   $*"; RESULT+=("OK    $*"); }
info() { echo "  [INFO] $*"; }
warn() { echo "  [WARN] $*"; RESULT+=("WARN  $*"); }
stop() {
  echo "  [STOP] $*"
  echo
  echo "=== YUMI licence setup STOPPED — nothing after this point was changed. Log: $LOG ==="
  exit 1
}
section() { echo; echo "== $* =="; }
trap 'echo "  [FAIL] line $LINENO: $BASH_COMMAND"; echo "=== setup FAILED (log: $LOG) ==="' ERR

echo "=== YUMI AI licence server setup — $TS UTC ==="

# ---------------------------------------------------------------- 1. preflight (read-only)
section "1. Preflight (read-only)"
[ "$(id -u)" = 0 ] || stop "run as root"
[[ "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || stop "--domain must be a plain host name, e.g. licence.example.com"
[ -n "$SUPPORT" ] && [ "${#SUPPORT}" -le 200 ] || stop "--support text required (max 200 chars)"
for f in server/src/app.mjs server/schema.sql server/db-users.sql server/node_modules/mysql2/package.json tests/e2e.test.mjs client/src/yumi/licence/manager.ts; do
  [ -f "$SRC/$f" ] || stop "package incomplete: $f missing"
done
. /etc/os-release
info "OS: $PRETTY_NAME ($(uname -m)), RAM $(awk '/MemTotal/{printf "%.1f GB", $2/1048576}' /proc/meminfo), free disk $(df -h / | awk 'NR==2{print $4}')"
case "$VERSION_ID" in 24.04|26.04) ok "Ubuntu $VERSION_ID supported" ;; *) warn "Ubuntu $VERSION_ID not tested (24.04/26.04 are)";; esac
[ "$(df --output=avail -k / | tail -1)" -gt 1500000 ] || stop "less than 1.5 GB free disk"

for t in ss ip getent curl; do command -v "$t" >/dev/null 2>&1 || [ "$t" = curl ] || stop "missing tool '$t' (Ubuntu package iproute2/libc-bin)"; done
port_owner() { { ss -ltnpH "sport = :$1" 2>/dev/null || true; } | sed -n 's/.*users:(("\([^"]*\)".*/\1/p' | sort -u | tr '\n' ' '; }
for p in 80 443; do
  o="$(port_owner $p)"
  if [ -z "$o" ]; then ok "port $p free"
  elif [ "$o" = "caddy " ]; then ok "port $p used by caddy (will be configured)"
  else stop "port $p is used by: $o— another web server runs here. Send this output to Claude (nothing changed)."
  fi
done
o="$(port_owner $PORT)"
if [ -n "$o" ] && [ "$o" != "node " ]; then stop "port $PORT used by: $o"; fi

if dpkg -s mariadb-server >/dev/null 2>&1; then stop "MariaDB is installed (this setup needs MySQL 8). Send this output to Claude."; fi
MYSQL_PRESENT=0
if command -v mysqld >/dev/null 2>&1 || dpkg -s mysql-server >/dev/null 2>&1; then
  MYSQL_PRESENT=1
  if ! mysql -uroot -NBe "SELECT 1" >/dev/null 2>&1; then
    [ "$TEST_MODE" = 1 ] || systemctl start mysql >/dev/null 2>&1 || true
    sleep 3
    E="$(mysql -uroot -NBe "SELECT 1" 2>&1 >/dev/null | head -1 || true)"
    [ -z "$E" ] || stop "MySQL is installed but root cannot log in through the local socket: $E — send this output to Claude."
  fi
  ok "MySQL already installed; root socket login works"
  if [ "$(mysql -uroot -NBe "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='$DB' AND table_name='licences'")" = 1 ]; then
    n="$(mysql -uroot -NBe "SELECT COUNT(*) FROM $DB.licences")"
    [ "$n" = 0 ] || stop "database $DB already has $n licence(s) — refusing to touch a live system"
    info "database $DB exists but has no licences (earlier unfinished run) — it will be rebuilt"
  fi
else
  info "MySQL not installed yet"
fi

if [ -f /etc/caddy/Caddyfile ] && ! grep -q "YUMI-LICENCE" /etc/caddy/Caddyfile; then
  if grep -q "/usr/share/caddy" /etc/caddy/Caddyfile && [ "$(grep -cvE '^\s*(#|$)' /etc/caddy/Caddyfile)" -le 6 ]; then
    ok "Caddy present with its default page (will be replaced; backup kept)"
  else
    stop "/etc/caddy/Caddyfile has custom content. Send this output to Claude (nothing changed)."
  fi
fi

DNS_IPS="$({ getent ahostsv4 "$DOMAIN" 2>/dev/null || true; } | awk '{print $1}' | sort -u | tr '\n' ' ')"
MY_IPS="$({ ip -4 -o addr show scope global 2>/dev/null || true; } | awk '{split($4,a,"/"); print a[1]}' | tr '\n' ' ')"
DNS_OK=0
for d in $DNS_IPS; do case " $MY_IPS " in *" $d "*) DNS_OK=1 ;; esac; done
if [ "$DNS_OK" = 1 ]; then ok "DNS $DOMAIN -> $DNS_IPS(this server)"
elif [ -z "$DNS_IPS" ]; then warn "DNS: $DOMAIN does not resolve yet — HTTPS will start by itself once the DNS record exists"
else warn "DNS: $DOMAIN -> $DNS_IPS but this server has $MY_IPS— check the A record"
fi
info "firewall (ufw): $(ufw status 2>/dev/null | head -1 || echo 'not installed') — ports 80 and 443 must be reachable"

# ---------------------------------------------------------------- 2. packages
section "2. Packages"
if [ "$TEST_MODE" = 1 ]; then
  info "TEST MODE: apt skipped"
else
  export DEBIAN_FRONTEND=noninteractive NEEDRESTART_MODE=a
  ( umask 022; apt-get update -qq && apt-get install -y -qq mysql-server nodejs caddy curl >/dev/null )
  systemctl enable --now mysql >/dev/null 2>&1 || true
fi
NODE="$(command -v node)"
NODE_V="$("$NODE" -p 'process.versions.node')"
"$NODE" -e 'const [a,b]=process.versions.node.split(".").map(Number); process.exit(a>22||(a===22&&b>=18)?0:1)' || stop "Node.js $NODE_V is too old (need 22.18+)"
for i in $(seq 1 30); do mysql -uroot -NBe "SELECT 1" >/dev/null 2>&1 && break; sleep 1; done
MYSQL_V="$(mysql -uroot -NBe 'SELECT VERSION()')"
ok "Node.js $NODE_V ($NODE), MySQL $MYSQL_V, Caddy $(caddy version 2>/dev/null | awk '{print $1}' || echo n/a)"
[ "$(mysql -uroot -NBe 'SELECT @@bind_address')" != "0.0.0.0" ] && [ "$(mysql -uroot -NBe 'SELECT @@bind_address')" != "*" ] \
  && ok "MySQL listens only locally ($(mysql -uroot -NBe 'SELECT @@bind_address'))" \
  || warn "MySQL bind-address is $(mysql -uroot -NBe 'SELECT @@bind_address') — it should be 127.0.0.1"

# ---------------------------------------------------------------- 3. program files
section "3. Program files"
id "$SVC_USER" >/dev/null 2>&1 || useradd --system --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$SVC_USER"
rm -rf "$APP.new"
mkdir -p "$APP.new"
cp -a "$SRC/server" "$SRC/client" "$SRC/tests" "$SRC/README.md" "$APP.new/"
[ -f "$SRC/YUMI_AI_Licence_Admin_Plan.md" ] && cp "$SRC/YUMI_AI_Licence_Admin_Plan.md" "$APP.new/"
rm -f "$APP.new/server/.env"
chown -R root:root "$APP.new"
chmod -R u=rwX,go=rX "$APP.new"
if [ -d "$APP" ]; then rm -rf "$APP.previous"; mv "$APP" "$APP.previous"; fi
mv "$APP.new" "$APP"
ok "installed to $APP (read-only for the service)"

# ---------------------------------------------------------------- 4. automated tests on this server
section "4. Automated tests on this server (real MySQL $MYSQL_V)"
TEST_OUT="$(cd "$APP" && timeout 300 "$NODE" --import ./tests/register.mjs --test --test-reporter=tap tests/e2e.test.mjs 2>&1 || true)"
PASS="$(printf '%s\n' "$TEST_OUT" | sed -n 's/^# pass //p')"
FAIL="$(printf '%s\n' "$TEST_OUT" | sed -n 's/^# fail //p')"
if [ "${FAIL:-x}" = 0 ] && [ "${PASS:-0}" -ge 33 ]; then
  ok "tests $PASS/$((PASS + FAIL)) passed"
else
  printf '%s\n' "$TEST_OUT" | grep -E "not ok|error:|Error" | head -20
  stop "tests failed (pass=${PASS:-?} fail=${FAIL:-?}) — real database NOT created"
fi

# ---------------------------------------------------------------- 5. database + least-privilege users
section "5. Database"
rand() { "$NODE" -e 'process.stdout.write(require("crypto").randomBytes(24).toString("base64url"))'; }
API_PW="$(rand)"
ADMIN_PW="$(rand)"
mysql -uroot -e "DROP DATABASE IF EXISTS $DB; CREATE DATABASE $DB CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
                 DROP USER IF EXISTS 'yumi_api'@'localhost'; DROP USER IF EXISTS 'yumi_admin'@'localhost';"
mysql -uroot "$DB" < "$APP/server/schema.sql"
sed -e "s/__DB__/$DB/g" -e "s/__API_PASSWORD__/$API_PW/g" -e "s/__ADMIN_PASSWORD__/$ADMIN_PW/g" "$APP/server/db-users.sql" | mysql -uroot
ok "database $DB created; users yumi_api (licence API) and yumi_admin (admin tool/panel) — no DELETE rights"

# ---------------------------------------------------------------- 6. secrets + signing key
section "6. Secrets and signing key"
install -d -m 0750 -o root -g "$SVC_USER" "$ETC" "$ETC/keys"
if [ -f "$ETC/keys/k1.private.pem" ]; then
  ok "signing key k1 already exists — kept (public key unchanged)"
else
  "$NODE" "$APP/server/tools/new-signing-key.mjs" "$ETC/keys" k1 >/dev/null
  ok "signing key k1 created (private key never shown)"
fi
chown root:"$SVC_USER" "$ETC/keys/k1.private.pem" "$ETC/keys/k1.public.txt"
chmod 0640 "$ETC/keys/k1.private.pem"
chmod 0644 "$ETC/keys/k1.public.txt"
write_env() { # file mode group user password
  local f="$1"
  cat > "$f.tmp" <<EOF
DB_SOCKET=$SOCK
DB_NAME=$DB
DB_USER=$4
DB_PASSWORD=$5
SIGNING_KEY_FILE=$ETC/keys/k1.private.pem
SIGNING_KEY_ID=k1
ISSUER=yumi-licence
LISTEN_HOST=127.0.0.1
LISTEN_PORT=$PORT
TRUST_PROXY=1
EOF
  chown root:"$3" "$f.tmp"; chmod "$2" "$f.tmp"; mv "$f.tmp" "$f"
}
write_env "$ETC/api.env" 0640 "$SVC_USER" yumi_api "$API_PW"
write_env "$ETC/admin.env" 0600 root yumi_admin "$ADMIN_PW"
unset API_PW ADMIN_PW
echo "$DOMAIN" > "$ETC/domain"; chmod 0644 "$ETC/domain"
ok "settings in $ETC (api.env readable by the service only, admin.env root only)"

cat > /usr/local/sbin/yumi-admin <<EOF
#!/bin/sh
# YUMI AI licence admin tool (root only). Example: yumi-admin list
exec "$NODE" --env-file=$ETC/admin.env $APP/server/admin.mjs "\$@"
EOF
chmod 0700 /usr/local/sbin/yumi-admin
/usr/local/sbin/yumi-admin setting support_contact "$SUPPORT" >/dev/null
ok "admin command: yumi-admin   (support text set: \"$SUPPORT\")"

# ---------------------------------------------------------------- 7. licence API service
section "7. Licence API service"
if [ "$TEST_MODE" = 1 ]; then chmod 0755 "$(dirname "$SOCK")"; fi   # workspace MySQL was started with umask 077
runuser -u "$SVC_USER" -- test -w "$SOCK" || stop "service user cannot reach the MySQL socket $SOCK ($(ls -ld "$(dirname "$SOCK")"))"
if [ "$TEST_MODE" = 1 ]; then
  pkill -f "$APP/server/src/server.mjs" 2>/dev/null || true
  runuser -u "$SVC_USER" -- "$NODE" --env-file="$ETC/api.env" "$APP/server/src/server.mjs" > /tmp/yumi-licence-api.test.log 2>&1 &
else
  cat > /etc/systemd/system/$SVC.service <<EOF
[Unit]
Description=YUMI AI licence API
After=network-online.target mysql.service
Wants=network-online.target mysql.service

[Service]
Type=simple
User=$SVC_USER
Group=$SVC_USER
WorkingDirectory=$APP/server
ExecStart=$NODE --env-file=$ETC/api.env $APP/server/src/server.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=-/run/mysqld
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectControlGroups=true
RestrictSUIDSGID=true
RestrictNamespaces=true
LockPersonality=true
CapabilityBoundingSet=
RestrictAddressFamilies=AF_UNIX AF_INET AF_INET6
MemoryMax=300M

[Install]
WantedBy=multi-user.target
EOF
  chmod 0644 /etc/systemd/system/$SVC.service
  systemctl daemon-reload
  systemctl enable "$SVC" >/dev/null 2>&1
  systemctl restart "$SVC"
fi
H=""
for i in $(seq 1 20); do
  H="$(curl -fsS --max-time 3 "http://127.0.0.1:$PORT/v1/health" 2>/dev/null || true)"
  [ -n "$H" ] && break; sleep 1
done
case "$H" in *'"ok":true'*) ok "licence API running on 127.0.0.1:$PORT (health: $H)" ;;
  *) [ "$TEST_MODE" = 1 ] && tail -5 /tmp/yumi-licence-api.test.log; [ "$TEST_MODE" = 1 ] || journalctl -u "$SVC" -n 20 --no-pager; stop "licence API did not start" ;;
esac

# ---------------------------------------------------------------- 8. HTTPS (Caddy)
section "8. HTTPS"
if [ "$TEST_MODE" = 1 ]; then
  info "TEST MODE: Caddy skipped"
else
  [ -f /etc/caddy/Caddyfile ] && cp -a /etc/caddy/Caddyfile "/etc/caddy/Caddyfile.before-yumi-$TS"
  cat > /etc/caddy/Caddyfile <<EOF
# YUMI-LICENCE — written by setup-vps.sh ($TS). Licence API for YUMI AI.
# admin.<domain> (admin panel) will be added here later.
$DOMAIN {
	request_body {
		max_size 16KB
	}
	reverse_proxy 127.0.0.1:$PORT
	header {
		-Server
		Strict-Transport-Security "max-age=31536000"
	}
}
EOF
  chmod 0644 /etc/caddy/Caddyfile
  caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null 2>&1 || stop "Caddy rejected the config (backup: /etc/caddy/Caddyfile.before-yumi-$TS)"
  systemctl enable caddy >/dev/null 2>&1
  systemctl restart caddy
  ok "Caddy configured for https://$DOMAIN (certificate is fetched automatically)"
  HS=""
  for i in $(seq 1 12); do
    HS="$(curl -fsS --max-time 5 "https://$DOMAIN/v1/health" 2>/dev/null || true)"
    [ -n "$HS" ] && break; sleep 5
  done
  case "$HS" in *'"ok":true'*) ok "LIVE: https://$DOMAIN/v1/health answers over HTTPS" ;;
    *) warn "https://$DOMAIN not answering yet (DNS record or ports 80/443). Caddy keeps retrying by itself." ;;
  esac
fi

# ---------------------------------------------------------------- 9. daily database backup
section "9. Daily backup"
if [ "$TEST_MODE" = 1 ]; then
  info "TEST MODE: backup job skipped"
else
  cat > /etc/cron.daily/yumi-licence-backup <<'EOF'
#!/bin/sh
# Daily dump of the YUMI licence database; keeps 14 days.
set -eu
umask 077
d=/var/backups/yumi-licence
mkdir -p "$d"
mysqldump --single-transaction --triggers yumi_licence | gzip > "$d/yumi_licence-$(date -u +%Y%m%d).sql.gz"
find "$d" -name 'yumi_licence-*.sql.gz' -mtime +14 -delete
EOF
  chmod 0700 /etc/cron.daily/yumi-licence-backup
  /etc/cron.daily/yumi-licence-backup && ok "daily backup to /var/backups/yumi-licence (first one made now; 14 days kept)"
fi

# ---------------------------------------------------------------- report
trap - ERR
echo
echo "=================== YUMI LICENCE SETUP REPORT ==================="
printf '%s\n' "${RESULT[@]}"
echo "-----------------------------------------------------------------"
echo "Licence API      : https://$DOMAIN   (local 127.0.0.1:$PORT)"
echo "PUBLIC key (safe to share, goes into the YUMI build): $(cat "$ETC/keys/k1.public.txt")"
echo "Admin command    : yumi-admin            (e.g. yumi-admin list)"
echo "Secrets          : $ETC (root only — never paste these anywhere)"
echo "Log              : $LOG"
echo "=== SETUP COMPLETE ==="
