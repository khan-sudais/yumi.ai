#!/bin/bash
# YUMI AI - MAC1: the first test of YUMI AI on a Mac (the published yumi-ai 1.1.0 from npm).
#
# Run it in Terminal:   bash ~/Downloads/YUMI-MAC1-Mac-Test.sh
#
# Needs: internet, the TEST licence key (typed into a hidden prompt), about 3 GB free disk, 20-40 minutes.
# Nothing from YUMI has to be on this Mac: the script downloads Node.js 24 (fingerprint checked) and YUMI AI itself.
# Safe: never uses sudo, never changes system settings or shell files. Everything goes into ~/YUMI-Test/MAC1-<time>.
# It refuses to run if YUMI is already set up in this Mac account. At the end it removes the background service,
# YUMI, its Node and ~/.yumi again, and frees the licence seat. Only the report stays.
# Best: run it in a separate standard Mac user account (like Windows Sandbox). It also works in your own account.
set -u

NODE_VER=24.22.1
NODE_SHA_ARM64=89c682593d76cd44233fa53b1563264e7de9cbb189cad169135c5b4fadfbc0a7
NODE_SHA_X64=d132557e7ee2b85af08b0c8c34338e65c6430f2238d01f727728ef42dc83b035
YUMI_VER=1.1.0
YUMI_SHA=48da9dc13827c74f724b265a29c431528e88c22ed0537185e74b7ede52835998
NEXT=1.1.1-mac1.1
PORT=18790
REGPORT=4873
LABEL=ai.openclaw.yumi
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
Y="$HOME/.yumi"
BASE="$HOME/YUMI-Test"
RUN="$BASE/MAC1-$(date +%Y%m%d-%H%M%S)"
R="$RUN/results"
REPORT="$R/report.log"
BIN="$RUN/node/bin"
PKGROOT="$RUN/node/lib/node_modules/yumi-ai"
TOK=$(LC_ALL=C tr -dc 'a-f0-9' </dev/urandom | head -c 32)
KEY=""
ACTIVATED=0
DEACTIVATED=0
SERVICE=0
CLEANED=0
FGPID=""
REGPID=""
UP=""
CHINA=0

say() { printf '%s\n' "$*"; }
die() { say "[STOP] $*"; [ -d "$R" ] && printf 'ERROR %s\n' "$*" >>"$REPORT"; exit 1; }
log() { printf '%s\n' "$*" | tee -a "$REPORT"; }
res() {
  local s=FAIL
  [ "$2" = 1 ] && s=PASS
  if [ -n "${3:-}" ]; then log "RESULT $s $1 - $3"; else log "RESULT $s $1"; fi
}
hide() { sed -E -e "s/${TOK}/<test-token>/g" -e 's/YUMI-[0-9A-Z]{5}(-[0-9A-Z]{5}){3}/YUMI-<hidden>/g'; }
logblock() {
  log "INFO $1:"
  printf '%s\n' "$2" | hide | grep -v -E '^[[:space:]]*$|npm warn|^[|o][[:space:]]*$' | head -n "${3:-12}" | sed 's/^/     /' | tee -a "$REPORT"
}
firstline() { printf '%s\n' "$1" | hide | grep -v -E '^[[:space:]]*$|- Your AI, your way|^[|o][[:space:]]*$' | head -n 1; }
since() { echo $(( $(date +%s) - $1 )); }
ok() { if "$@"; then echo 1; else echo 0; fi; }
has() { printf '%s' "$1" 2>/dev/null | grep -q -E "$2"; }
cnt() { local n; n=$(grep -c -- "$1" "$2" 2>/dev/null); echo "${n:-0}"; }

# Run a command with a time limit (macOS has no "timeout" command).
run_limited() {
  local secs=$1
  shift
  "$@" &
  local pid=$!
  ( sleep "$secs"; kill -TERM "$pid" 2>/dev/null ) >/dev/null 2>&1 &
  local watch=$!
  wait "$pid"
  local rc=$?
  kill "$watch" 2>/dev/null
  wait "$watch" 2>/dev/null
  return $rc
}
ycmd() {
  # npm removes and re-creates the yumi command while it installs; wait for it instead of failing.
  local i=0
  while [ ! -x "$BIN/yumi" ] && [ $i -lt 60 ]; do sleep 2; i=$((i + 1)); done
  [ -x "$BIN/yumi" ] || { echo "the yumi command is missing"; return 127; }
  run_limited 900 "$BIN/yumi" "$@" 2>&1
}
npmc() { run_limited 2400 "$BIN/npm" "$@" 2>&1; }
jget() { "$BIN/node" "$RUN/tools/j.mjs" "$1" 2>/dev/null; }
callraw() { ycmd gateway call "$1" --url "ws://127.0.0.1:$PORT" --token "$TOK" --json --timeout 15000; }
port_answers() { nc -z 127.0.0.1 "$1" >/dev/null 2>&1; }
wait_port_free() { local i=0; while port_answers "$PORT" && [ $i -lt 60 ]; do sleep 2; i=$((i + 1)); done; }
installed() { "$BIN/node" -e 'try{console.log(require(process.argv[1]).version)}catch{console.log("")}' "$PKGROOT/package.json" 2>/dev/null; }
listener_pid() { lsof -nP -iTCP:"$PORT" -sTCP:LISTEN -t 2>/dev/null | head -n 1; }
waitup() {
  local t0 last raw
  t0=$(date +%s)
  last=""
  while [ "$(since "$t0")" -lt "$1" ]; do
    raw=$(callraw yumi.licence.status)
    if printf '%s' "$raw" | jget allowed >/dev/null || printf '%s' "$raw" | jget code >/dev/null; then since "$t0"; return 0; fi
    last=$raw
    sleep 3
  done
  logblock 'last answer while waiting' "$last" 6 >/dev/null
  echo -1
  return 1
}
logfiles() {
  { find /tmp/openclaw -maxdepth 1 -name 'openclaw*.log' 2>/dev/null
    find "${TMPDIR:-/tmp}" -maxdepth 2 -path '*openclaw*' -name 'openclaw*.log' 2>/dev/null; } | sort -u
}
update_results() { cnt ' RESULT ' "$Y/logs/yumi-update.log"; }
# A command in a real terminal (pseudo-terminal), so YUMI's wording filter is active as for a customer.
ttyrun() {
  local f="$R/tty-$1.txt"
  shift
  script -q "$f" "$BIN/yumi" "$@" >/dev/null 2>&1
  "$BIN/node" -e 'const s=require("fs").readFileSync(process.argv[1],"utf8");process.stdout.write(s.replace(/\x1b\[[0-9;?]*[A-Za-z]|\x1b\][^\x07]*\x07|\r/g,""))' "$f" 2>/dev/null
}

cleanup() {
  [ "$CLEANED" = 1 ] && return
  CLEANED=1
  trap - INT TERM
  [ -d "$R" ] || return
  log "-- 12. Clean up"
  if [ "$ACTIVATED" = 1 ] && [ "$DEACTIVATED" = 0 ]; then
    d=$(ycmd licence deactivate --yes)
    log "INFO seat freed after an early stop: $(printf '%s' "$d" | grep -c 'seat is free')"
  fi
  if [ -n "$FGPID" ]; then kill -9 "$FGPID" 2>/dev/null; fi
  if [ "$SERVICE" = 1 ]; then ycmd gateway stop --force >/dev/null; ycmd gateway uninstall >/dev/null; fi
  if [ -n "$REGPID" ]; then kill "$REGPID" 2>/dev/null; fi
  # Start-up times and warnings from YUMI's logs, before they are removed.
  local lf
  lf=$(logfiles)
  if [ -n "$lf" ]; then
    printf '%s\n' "$lf" | while IFS= read -r f; do grep -h -E 'startup phase: (process\.bootstrap|config\.auth [0-9]|http\.bound|ready [0-9])' "$f"; done 2>/dev/null | hide >"$R/startup-phases.txt"
    printf '%s\n' "$lf" | while IFS= read -r f; do grep -h -i -E '"logLevelName":"(WARN|ERROR|FATAL)"|[^a-z](warn|error|failed)[^a-z]' "$f"; done 2>/dev/null | hide | cut -c1-400 | awk '!seen[substr($0,1,160)]++' | head -n 300 >"$R/log-warnings.txt"
    log "INFO start to ready for every start (seconds): $(grep -o 'ready [0-9.]*ms total=[0-9.]*ms' "$R/startup-phases.txt" | sed -E 's/.*total=([0-9.]+)ms/\1/' | awk '{printf "%s%d", (NR>1?", ":""), $1/1000+0.5}')"
    logblock 'YUMI log warnings and errors (first 25 different ones; all in results/log-warnings.txt)' "$(cut -c1-300 "$R/log-warnings.txt")" 25
  fi
  if [ -x "$BIN/npm" ]; then npmc uninstall -g yumi-ai >/dev/null; fi
  res '24 background service removed and YUMI uninstalled' "$(ok test ! -e "$PLIST" -a ! -e "$BIN/yumi")"
  rm -f "$HOME/.Trash/$LABEL.plist"
  if [ "$PRE_Y" = 0 ] && [ -d "$Y" ]; then rm -rf "$HOME/.yumi"; fi
  if [ "$PRE_NPM" = 0 ] && [ -d "$HOME/.npm" ]; then rm -rf "$HOME/.npm"; fi
  if [ "$PRE_TMPOC" = 0 ] && [ -d /tmp/openclaw ]; then rm -rf /tmp/openclaw; fi
  rm -rf "$RUN/node" "$RUN/reg" "$RUN/input" "$RUN/tools" "$RUN"/node-v*.tar.gz
  log "== MAC1 end $(date '+%Y-%m-%d %H:%M:%S') ($(( $(since "$T0") / 60 )) minutes) =="
  local pass all
  pass=$(grep -c '^RESULT PASS' "$REPORT")
  all=$(grep -c '^RESULT ' "$REPORT")
  say ""
  say "=================== MAC1 REPORT ==================="
  grep '^RESULT ' "$REPORT"
  say "=== MAC1 RESULT: $pass/$all PASS ==="
  say "Report folder: $R"
  say "Copy everything from '== MAC1' down and paste it to Claude (or send the file $REPORT)."
}
trap cleanup EXIT
trap 'say "[STOP] stopped by you (Ctrl+C) - cleaning up"; exit 130' INT TERM

T0=$(date +%s)
say "== MAC1. YUMI AI ${YUMI_VER} on a Mac: install, licence, background service, dashboard, add-ons, Update now =="

say "-- 1. Preflight"
[ "$(uname -s)" = Darwin ] || die "This test is for a Mac."
if [ "$(sysctl -n hw.optional.arm64 2>/dev/null)" = 1 ]; then NARCH=arm64; NODE_SHA=$NODE_SHA_ARM64; else NARCH=x64; NODE_SHA=$NODE_SHA_X64; fi
[ -e "$Y" ] && die "YUMI data already exists in this account ($Y). MAC1 needs an account without YUMI. Use a new Mac user account."
[ -e "$PLIST" ] && die "A YUMI background service already exists ($PLIST). Use a new Mac user account."
port_answers "$PORT" && die "Port $PORT is in use (is YUMI or OpenClaw already running?)."
port_answers "$REGPORT" && die "Port $REGPORT is in use. Close the program using it and run again."
FREE_GB=$(df -g "$HOME" | awk 'NR==2 {print $4}')
[ "${FREE_GB:-0}" -ge 3 ] || die "Only ${FREE_GB} GB free disk; MAC1 needs about 3 GB."
PRE_Y=0
PRE_NPM=0
[ -d "$HOME/.npm" ] && PRE_NPM=1
PRE_TMPOC=0
[ -d /tmp/openclaw ] && PRE_TMPOC=1
TZNAME=$(readlink /etc/localtime 2>/dev/null | sed 's#.*/zoneinfo/##')
case "$TZNAME" in Asia/Shanghai | Asia/Chongqing | Asia/Chungking | Asia/Harbin | Asia/Urumqi | Asia/Kashgar | PRC) CHINA=1 ;; esac
probe() { curl -s -o /dev/null -w '%{http_code} %{time_total}' --max-time 30 -H 'accept: application/vnd.npm.install-v1+json' "$1/yumi-ai" 2>/dev/null; }
PM=$(probe https://registry.npmmirror.com)
PN=$(probe https://registry.npmjs.org)
MOK=0; NOK=0
case "$PM" in 200*) MOK=1 ;; esac
case "$PN" in 200*) NOK=1 ;; esac
if [ "$CHINA" = 1 ] && [ "$MOK" = 1 ]; then UP=https://registry.npmmirror.com
elif [ "$MOK" = 1 ] && [ "$NOK" = 1 ]; then
  if awk -v a="${PM#* }" -v b="${PN#* }" 'BEGIN{exit !(a<b)}'; then UP=https://registry.npmmirror.com; else UP=https://registry.npmjs.org; fi
elif [ "$MOK" = 1 ]; then UP=https://registry.npmmirror.com
elif [ "$NOK" = 1 ]; then UP=https://registry.npmjs.org
else die "Neither registry.npmmirror.com nor registry.npmjs.org answers. Check the internet connection."; fi
mkdir -p "$R" "$RUN/tools" "$RUN/input" || die "cannot create $RUN"
: >"$REPORT"
log "== MAC1 start $(date '+%Y-%m-%d %H:%M:%S') =="
log "INFO Mac: $(sysctl -n hw.model 2>/dev/null), $(sysctl -n machdep.cpu.brand_string 2>/dev/null), $(( $(sysctl -n hw.memsize 2>/dev/null || echo 0) / 1073741824 )) GB memory, ${FREE_GB} GB free disk"
log "INFO macOS $(sw_vers -productVersion 2>/dev/null) ($(sw_vers -buildVersion 2>/dev/null)), $(uname -m), Rosetta: $(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0), shell $SHELL, admin user: $(id -Gn | tr ' ' '\n' | grep -qx admin && echo yes || echo no)"
log "INFO time zone: $TZNAME (mainland China: $CHINA)"
log "INFO registries: npmmirror $PM s, npmjs $PN s -> using $UP"
log "INFO other Node already on this Mac (not used): $(command -v node 2>/dev/null || echo none) $(node -v 2>/dev/null || true); ~/.npmrc has a registry line: $(cnt '^registry' "$HOME/.npmrc"); ~/.openclaw exists: $( [ -d "$HOME/.openclaw" ] && echo yes || echo no)"
say ""
say "Next: the TEST licence key. It is hidden while you type or paste, used once, and the seat is freed at the end."
read -r -s -p "Paste the TEST licence key and press Enter: " KEY
say ""
KEY=$(printf '%s' "$KEY" | tr -d '[:space:]')
[ -n "$KEY" ] || die "no key entered"
say "Thank you. The test now runs by itself (20-40 minutes). If macOS shows a message about \"node\" (network, files,"
say "background items), note what it says - a screenshot helps - and choose Allow."

cat >"$RUN/tools/j.mjs" <<'JS'
// Prints one field (a.b.c) of the first JSON object in stdin; exit 1 when it is missing.
let s = "";
process.stdin.on("data", (d) => (s += d)).on("end", () => {
  const m = s.match(/\{[\s\S]*\}/);
  if (!m) process.exit(1);
  let v;
  try { v = JSON.parse(m[0]); } catch { process.exit(1); }
  for (const k of (process.argv[2] || "").split(".").filter(Boolean)) v = v == null ? undefined : v[k];
  if (v === undefined) process.exit(1);
  console.log(typeof v === "object" ? JSON.stringify(v) : String(v));
});
JS
cat >"$RUN/tools/registry.mjs" <<'JS'
// MAC1 test registry (Node built-ins only).
//   node registry.mjs prepare <yumi-ai-X.tgz> <regDir> <next-version>  -> the file unchanged + a renumbered copy
//   node registry.mjs serve <regDir> <upstream-registry> <port>         -> yumi-ai from regDir, others from upstream
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
const [mode, a, b, c] = process.argv.slice(2);
const meta = (pkg, v) => ({ name: pkg.name, version: v, bin: pkg.bin, dependencies: pkg.dependencies,
  optionalDependencies: pkg.optionalDependencies, bundleDependencies: pkg.bundleDependencies, engines: pkg.engines });
if (mode === "prepare") {
  const src = path.resolve(a), reg = path.resolve(b), next = String(c), dir = path.join(reg, "work");
  fs.mkdirSync(dir, { recursive: true });
  execFileSync("tar", ["-xzf", src, "-C", dir]);
  const pj = path.join(dir, "package", "package.json");
  const pkg = JSON.parse(fs.readFileSync(pj, "utf8"));
  const release = pkg.version;
  fs.copyFileSync(src, path.join(reg, `yumi-ai-${release}.tgz`));
  fs.writeFileSync(path.join(reg, `${release}.json`), JSON.stringify(meta(pkg, release)));
  pkg.version = next;
  fs.writeFileSync(pj, JSON.stringify(pkg, null, 2));
  execFileSync("tar", ["-czf", path.join(reg, `yumi-ai-${next}.tgz`), "-C", dir, "package"]);
  fs.writeFileSync(path.join(reg, `${next}.json`), JSON.stringify(meta(pkg, next)));
  fs.rmSync(dir, { recursive: true, force: true });
  fs.writeFileSync(path.join(reg, "latest.txt"), release);
  console.log(`prepared ${release} (unchanged) and ${next} (same content, new version number)`);
} else if (mode === "serve") {
  const reg = path.resolve(a), upstream = String(b).replace(/\/+$/, ""), port = Number(c), versions = {};
  for (const f of fs.readdirSync(reg).filter((x) => /^yumi-ai-.+\.tgz$/.test(x))) {
    const v = f.slice(8, -4);
    const integrity = `sha512-${createHash("sha512").update(fs.readFileSync(path.join(reg, f))).digest("base64")}`;
    versions[v] = { ...JSON.parse(fs.readFileSync(path.join(reg, `${v}.json`), "utf8")),
      dist: { tarball: `http://127.0.0.1:${port}/yumi-ai/-/${f}`, integrity } };
  }
  http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    const tgz = url.match(/^\/yumi-ai\/-\/(yumi-ai-[^/]+\.tgz)$/);
    if (tgz && fs.existsSync(path.join(reg, tgz[1]))) {
      res.writeHead(200, { "content-type": "application/octet-stream" });
      fs.createReadStream(path.join(reg, tgz[1])).pipe(res);
    } else if (url === "/yumi-ai") {
      const latest = fs.readFileSync(path.join(reg, "latest.txt"), "utf8").trim();
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ name: "yumi-ai", "dist-tags": { latest }, versions }));
    } else {
      res.writeHead(302, { location: upstream + req.url });
      res.end();
    }
  }).listen(port, "127.0.0.1", () => console.log(`test registry on http://127.0.0.1:${port}`));
}
JS

log "-- 2. Node.js ${NODE_VER} in the test folder (no admin password; YUMI's proposed way for Mac customers)"
NF="node-v${NODE_VER}-darwin-${NARCH}.tar.gz"
NU1="https://nodejs.org/dist/v${NODE_VER}/${NF}"
NU2="https://cdn.npmmirror.com/binaries/node/v${NODE_VER}/${NF}"
NU3="https://registry.npmmirror.com/-/binary/node/v${NODE_VER}/${NF}"
if [ "$CHINA" = 1 ]; then NURLS="$NU2 $NU3 $NU1"; else NURLS="$NU1 $NU2 $NU3"; fi
t=$(date +%s)
NODEOK=0
NFROM=""
for u in $NURLS; do
  rm -f "$RUN/$NF"
  if curl -fsSL --retry 2 --connect-timeout 20 --max-time 1500 -o "$RUN/$NF" "$u" \
    && [ "$(shasum -a 256 "$RUN/$NF" | awk '{print $1}')" = "$NODE_SHA" ]; then NODEOK=1; NFROM=${u#https://}; NFROM=${NFROM%%/*}; break; fi
done
[ "$NODEOK" = 1 ] && tar -xzf "$RUN/$NF" -C "$RUN" && mv "$RUN/node-v${NODE_VER}-darwin-${NARCH}" "$RUN/node" && rm -f "$RUN/$NF"
res '1 Node.js 24 ready (official fingerprint checked)' "$(ok test -x "$BIN/node")" "$(since "$t") s from ${NFROM:-nowhere}, $("$BIN/node" -v 2>/dev/null) $NARCH"
[ -x "$BIN/node" ] || die "Node could not be downloaded."
export PATH="$BIN:/usr/bin:/bin:/usr/sbin:/sbin"
# Global installs go into this Node's own folder (owned by you, no sudo), even if ~/.npmrc names another folder.
export npm_config_prefix="$RUN/node"

log "-- 3. Install YUMI AI ${YUMI_VER} (npm install -g, as a customer would)"
t=$(date +%s)
ni=$(npmc install -g "yumi-ai@${YUMI_VER}" --registry "$UP" --no-audit --no-fund)
nic=$?
res "2 YUMI AI ${YUMI_VER} installed" "$(ok test "$(installed)" = "$YUMI_VER")" "npm exit $nic, $(since "$t") s from $UP"
log "INFO npm: $(printf '%s\n' "$ni" | grep -E '^added|^changed' | head -n 1); install-scripts warnings: $(printf '%s\n' "$ni" | grep -c 'install-scripts'); ERESOLVE: $(printf '%s\n' "$ni" | grep -c ERESOLVE); npm $("$BIN/npm" -v)"
[ "$(installed)" = "$YUMI_VER" ] || { logblock 'npm output' "$ni" 25; die "YUMI install failed"; }
v=$(ycmd --version)
res "3 version is ${YUMI_VER}" "$(ok has "$v" "YUMI AI ${YUMI_VER} ")" "$(firstline "$v")"

log "-- 4. Licence (login token as yumi onboard saves it, then activation on the real licence server)"
ycmd config set gateway.mode local >/dev/null
ycmd config set gateway.auth.mode token >/dev/null
cs=$(ycmd config set gateway.auth.token "$TOK")
csc=$?
a=$(ycmd activate "$KEY")
KEY=""
if printf '%s' "$a" | grep -q -E 'YUMI AI is active|plan ends soon'; then ACTIVATED=1; fi
res '4 login token saved and licence activated' "$(ok test "$csc" = 0 -a "$ACTIVATED" = 1)" "$(firstline "$a")"
[ "$ACTIVATED" = 1 ] || { logblock 'yumi activate' "$a" 12; die "activation failed"; }
logblock 'activation' "$a" 8

log "-- 5. Background service (LaunchAgent), as the website will set it up"
gi=$(ycmd gateway install --port "$PORT" --allow-unconfigured)
gic=$?
[ -e "$PLIST" ] && SERVICE=1
gs=$(ycmd gateway start)
t=$(date +%s)
w=$(waitup 600)
res '5 background service installed and YUMI answers' "$(ok test "$SERVICE" = 1 -a "$w" -ge 0)" "install exit $gic, answers ${w} s after start"
[ "$SERVICE" = 1 ] || logblock 'yumi gateway install' "$gi" 20
[ "$w" -ge 0 ] || { logblock 'yumi gateway start' "$gs" 12; die "YUMI did not answer"; }
if [ -e "$PLIST" ]; then
  log "INFO LaunchAgent $PLIST: Label=$(plutil -extract Label raw -o - "$PLIST" 2>/dev/null) RunAtLoad=$(plutil -extract RunAtLoad raw -o - "$PLIST" 2>/dev/null) KeepAlive=$(plutil -extract KeepAlive raw -o - "$PLIST" 2>/dev/null) ProcessType=$(plutil -extract ProcessType raw -o - "$PLIST" 2>/dev/null)"
  log "INFO LaunchAgent program: $(plutil -convert json -o - "$PLIST" 2>/dev/null | "$BIN/node" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const p=JSON.parse(s);console.log((p.ProgramArguments||[]).join(" ").replaceAll(process.env.HOME,"~"));console.log("env names: "+Object.keys(p.EnvironmentVariables||{}).sort().join(" "))})' | hide | tr '\n' ' ')"
fi
log "INFO launchd: $(launchctl print "gui/$(id -u)/$LABEL" 2>/dev/null | grep -E '^[[:space:]]*(state|pid|last exit code) =' | tr -s ' \t' ' ' | tr '\n' ';')"
lp=$(listener_pid)
log "INFO YUMI process (as Activity Monitor lists it): $(ps -o comm= -p "${lp:-1}" 2>/dev/null | sed "s#$HOME#~#g") | $(ps -o args= -p "${lp:-1}" 2>/dev/null | cut -c1-200 | sed "s#$HOME#~#g" | hide)"

log "-- 6. Licence, status and dashboard"
ls=$(callraw yumi.licence.status)
res '6 licence active (asked through the running YUMI)' "$(ok test "$(printf '%s' "$ls" | jget allowed)" = true)" "code $(printf '%s' "$ls" | jget code)"
logblock 'yumi licence status' "$(ycmd licence status)" 8
gst=$(ycmd gateway status)
res '7 gateway status is clean' "$(ok sh -c '! printf "%s" "$1" 2>/dev/null | grep -q -E "\(invalid\)|ownership|out of date"' _ "$gst")" "$(firstline "$gst")"
logblock 'yumi gateway status' "$gst" 18
page=$(curl -s --max-time 30 "http://127.0.0.1:$PORT/")
title=$(printf '%s' "$page" | sed -n 's:.*<title>\([^<]*\)</title>.*:\1:p' | head -n 1)
res '8 dashboard page is YUMI AI (no OpenClaw text)' "$(ok sh -c 'printf "%s" "$1" 2>/dev/null | grep -q "YUMI AI" && ! printf "%s" "$2" 2>/dev/null | grep -q OpenClaw' _ "$title" "$page")" "title: $title"
js=$(printf '%s' "$page" | grep -o 'src="\.\{0,1\}/assets/index-[^"]*\.js"' | head -n 1 | sed -E 's/src="\.?\///; s/"$//')
res '9 dashboard app file loads' "$(ok test "$(curl -s -o /dev/null -w '%{http_code}' --max-time 30 "http://127.0.0.1:$PORT/$js")" = 200)" "$js"

log "-- 7. Terminal text in a real terminal (customers see this)"
tt=""
for c in help status licence channels plugins; do
  case $c in
    help) o=$(ttyrun help --help) ;;
    status) o=$(ttyrun status gateway status) ;;
    licence) o=$(ttyrun licence licence status) ;;
    channels) o=$(ttyrun channels channels list --all) ;;
    plugins) o=$(ttyrun plugins plugins list) ;;
  esac
  tt="$tt
$o"
done
leaks=$(printf '%s\n' "$tt" | grep -E 'OpenClaw|openclaw\.ai' | grep -v 'open-source OpenClaw' | hide)
nleaks=$(printf '%s' "$leaks" | grep -c . || true)
if has "$tt" "YUMI"; then
  res '10 terminal shows YUMI AI (no OpenClaw) in 5 commands' "$(ok test "$nleaks" = 0)" "$nleaks lines with OpenClaw"
else res '10 terminal shows YUMI AI (no OpenClaw) in 5 commands' 0 'could not capture the terminal text'; fi
[ "$nleaks" = 0 ] || logblock 'lines with OpenClaw' "$leaks" 10

log "-- 8. Channels and add-ons with yumi commands"
ch=$(ycmd channels list --all)
res '11 Feishu and WhatsApp built in' "$(ok sh -c 'printf "%s" "$1" 2>/dev/null | grep -qi feishu && printf "%s" "$1" 2>/dev/null | grep -qi whatsapp' _ "$ch")"
sr=$(ycmd skills search weather --json --limit 5)
ref=$(printf '%s' "$sr" | "$BIN/node" -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s.slice(s.indexOf("{")));for(const e of j.results||[]){const r=e.installRef||e.slug;if(r){console.log(r);return}}}catch{}})')
res '12a ClawHub skill search' "$(ok test -n "$ref")" "$ref"
if [ -n "$ref" ]; then
  si=$(ycmd skills install "$ref")
  sic=$?
  res '12b ClawHub skill install' "$(ok test "$sic" = 0)" "$(firstline "$si" | cut -c1-120)"
  [ "$sic" = 0 ] || logblock 'yumi skills install' "$si" 12
else res '12b ClawHub skill install' 0 'no search result'; fi
t=$(date +%s)
q=$(ycmd plugins install '@tencent-connect/openclaw-qqbot' --force)
qc=$?
res '13a QQ add-on' "$(ok sh -c '[ "$1" = 0 ] && printf "%s" "$2" 2>/dev/null | grep -q "Installed plugin"' _ "$qc" "$q")" "exit $qc, $(since "$t") s"
logblock 'QQ add-on output' "$q" 10
t=$(date +%s)
wx=$(ycmd plugins install '@tencent-weixin/openclaw-weixin@2.4.10' --force)
wxc=$?
we=$(ycmd plugins enable openclaw-weixin)
wec=$?
res '13b WeChat add-on 2.4.10' "$(ok sh -c '[ "$1" = 0 ] && [ "$3" = 0 ] && printf "%s" "$2" 2>/dev/null | grep -q "Installed plugin"' _ "$wxc" "$wx" "$wec")" "exit $wxc, $(since "$t") s"
logblock 'WeChat add-on output' "$wx" 10
dec=$(logfiles | while IFS= read -r f; do grep -h -o 'add-ons[^"]*download from[^"]*' "$f"; done 2>/dev/null | tail -n 1)
if [ "$CHINA" = 1 ]; then
  res '13c add-ons came from the China mirror (YUMI log)' "$(ok sh -c 'printf "%s" "$1" 2>/dev/null | grep -q "download from registry.npmmirror.com"' _ "$dec")" "$dec"
else log "INFO add-on download source (YUMI log): ${dec:-not found}"; fi
ycmd config set plugins.entries.tavily.enabled true >/dev/null
tc1=$?
ycmd config set tools.web.search.provider tavily >/dev/null
tc2=$?
res '13d Tavily web search settings accepted' "$(ok test "$tc1" = 0 -a "$tc2" = 0)"
ycmd gateway stop --force >/dev/null
wait_port_free
ycmd gateway start >/dev/null
w=$(waitup 600)
pl=$(ycmd plugins list --enabled)
res '13e add-ons loaded after a restart' "$(ok sh -c '[ "$1" -ge 0 ] && printf "%s" "$2" 2>/dev/null | grep -q qqbot && printf "%s" "$2" 2>/dev/null | grep -q weixin && printf "%s" "$2" 2>/dev/null | grep -qi tavily' _ "$w" "$pl")" "restart ${w} s"

log "-- 9. Update checks"
uc=$(ycmd update --check)
res '14 yumi update --check never offers an older version' "$(ok sh -c 'printf "%s" "$1" 2>/dev/null | grep -q -E "nothing to do|already installed|newer than"' _ "$uc")" "$(firstline "$uc")"
export YUMI_AGENT_EXEC=1
ag=$(ycmd update --check)
unset YUMI_AGENT_EXEC
res '15 the AI cannot run yumi update from a chat' "$(ok sh -c 'printf "%s" "$1" 2>/dev/null | grep -q "cannot update itself from a chat"' _ "$ag")"

log "-- 10. Update now on a Mac: ${YUMI_VER} to a renumbered test copy (${NEXT}) from a local test registry"
pk=$(cd "$RUN/input" && npmc pack "yumi-ai@${YUMI_VER}" --registry "$UP")
PF="$RUN/input/yumi-ai-${YUMI_VER}.tgz"
res "16a the npm file is the tested ${YUMI_VER} file (R51E build 4)" "$(ok test "$(shasum -a 256 "$PF" 2>/dev/null | awk '{print $1}')" = "$YUMI_SHA")" "SHA256 $(shasum -a 256 "$PF" 2>/dev/null | cut -c1-16)..."
pr=$("$BIN/node" "$RUN/tools/registry.mjs" prepare "$PF" "$RUN/reg" "$NEXT" 2>&1)
"$BIN/node" "$RUN/tools/registry.mjs" serve "$RUN/reg" "$UP" "$REGPORT" >"$R/registry.out" 2>&1 &
REGPID=$!
i=0
while [ $i -lt 30 ] && [ "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:$REGPORT/yumi-ai")" != 200 ]; do sleep 1; i=$((i + 1)); done
regok=$(ok test "$(curl -s -o /dev/null -w '%{http_code}' --max-time 5 "http://127.0.0.1:$REGPORT/yumi-ai")" = 200)
res '16 test registry ready' "$regok" "$(printf '%s' "$pr" | tail -n 1)"
if [ "$regok" = 1 ]; then
  ycmd gateway stop --force >/dev/null
  wait_port_free
  export YUMI_UPDATE_REGISTRIES="http://127.0.0.1:$REGPORT"
  ri=$(ycmd gateway install --force --port "$PORT" --allow-unconfigured)
  ric=$?
  unset YUMI_UPDATE_REGISTRIES
  ycmd gateway start >/dev/null
  w=$(waitup 600)
  res '17 service set to the test registry (test step only) and answers' "$(ok test "$ric" = 0 -a "$w" -ge 0)" "${w} s"
  printf '%s' "$NEXT" >"$RUN/reg/latest.txt"
  us=$(callraw yumi.update.status)
  ur=$(callraw yumi.update.run)
  res '18 Update now accepted' "$(ok test "$(printf '%s' "$us" | jget canUpdateHere)" = true -a "$(printf '%s' "$ur" | jget started)" = true)" "target $(printf '%s' "$ur" | jget target)"
  [ "$(printf '%s' "$ur" | jget started)" = true ] || logblock 'update status and run answers' "$us
$ur" 12
  t=$(date +%s)
  before=$(update_results)
  while [ "$(since "$t")" -lt 1800 ] && [ "$(update_results)" -le "$before" ]; do sleep 10; done
  done_after=$(since "$t")
  w=$(waitup 600)
  res '19 Update now: YUMI updated and answers again' "$(ok test "$(installed)" = "$NEXT" -a "$w" -ge 0)" "update finished after ${done_after} s, answers after $(since "$t") s, installed $(installed)"
  ul=$(cat "$Y/logs/yumi-update.log" 2>/dev/null)
  back=$(printf '%s\n' "$ul" | grep -o 'running again ([0-9]* s)' | tail -n 1)
  bs=$(printf '%s' "$back" | grep -o '[0-9][0-9]*' | head -n 1)
  res '19b YUMI back within 3 minutes after the update restart' "$(ok test -n "$bs" -a "${bs:-999}" -le 180)" "$back"
  res '20 update log: RESULT ok and YUMI seen running again' "$(ok sh -c 'printf "%s" "$1" 2>/dev/null | grep -q "RESULT ok $2" && printf "%s" "$1" 2>/dev/null | grep -q "running again"' _ "$ul" "$NEXT")"
  logblock 'update log (npm warnings left out)' "$ul" 25
  ls2=$(callraw yumi.licence.status)
  res '21 licence still active after the update' "$(ok test "$(printf '%s' "$ls2" | jget allowed)" = true)" "code $(printf '%s' "$ls2" | jget code)"
fi

log "-- 11. Start times and macOS restarting YUMI"
ycmd gateway stop --force >/dev/null
wait_port_free
t=$(date +%s)
"$BIN/node" "$PKGROOT/yumi.mjs" gateway run --port "$PORT" --allow-unconfigured >"$R/direct-start.out" 2>&1 &
FGPID=$!
w=$(waitup 600)
log "INFO YUMI started directly answers after ${w} s"
kill "$FGPID" 2>/dev/null
i=0
while kill -0 "$FGPID" 2>/dev/null && [ $i -lt 30 ]; do sleep 1; i=$((i + 1)); done
kill -9 "$FGPID" 2>/dev/null
FGPID=""
wait_port_free
t=$(date +%s)
ycmd gateway start >/dev/null
w=$(waitup 600)
log "INFO \"yumi gateway start\" until YUMI answers: $(since "$t") s"
lp=$(listener_pid)
if [ -n "$lp" ]; then
  kill -9 "$lp" 2>/dev/null
  t=$(date +%s)
  sleep 3
  w=$(waitup 300)
  res '22 macOS starts YUMI again after a crash (LaunchAgent KeepAlive)' "$(ok test "$w" -ge 0)" "answers again after $(since "$t") s"
else res '22 macOS starts YUMI again after a crash (LaunchAgent KeepAlive)' 0 'YUMI process not found'; fi
t=$(date +%s)
launchctl kickstart -k "gui/$(id -u)/$LABEL" >/dev/null 2>&1
sleep 3
w=$(waitup 300)
log "INFO restart like at login (launchctl kickstart): answers after $(since "$t") s"

d=$(ycmd licence deactivate --yes)
printf '%s' "$d" | grep -q 'seat is free' && DEACTIVATED=1
res '23 deactivate frees the seat' "$DEACTIVATED" "$(firstline "$d")"
exit 0
