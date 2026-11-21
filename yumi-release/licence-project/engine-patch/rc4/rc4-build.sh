#!/usr/bin/env bash
# YUMI AI 1.0.0 RC4 build = RC3 + licence system (L2) + RC4 help branding.
# Runs in WSL Ubuntu as your normal user. Works only on NEW folders:
#   ~/yumi-build/YUMI-AI-1.0.0-R44-RC4/{source,stage,smoke,pack}  and  D:\...\YUMI-AI-1.0.0-RC4-CANDIDATE
# Never touches R24 / R33 / RC1-RC3 stages, the old YUMI, OpenClaw, or Windows settings.
set -Eeuo pipefail

KIT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
B="$HOME/yumi-build"
TC="$B/toolchain/node-v24.22.1-linux-x64/bin"
PNPM="$B/toolchain/pnpm/node_modules/.bin/pnpm"
STORE="$B/pnpm-store"
R33="$B/YUMI-AI-1.0.0-R33-Linux/source"
RC3STAGE="${RC3STAGE:-$B/YUMI-AI-1.0.0-RC3-Pack/stage}"
OUT="$B/YUMI-AI-1.0.0-R44-RC4"
WIN="${YUMI_WIN_RELEASE:-/mnt/d/Downloads/YUMI-AI-Release/release-candidates}"
WINOUT="$WIN/YUMI-AI-1.0.0-RC4-CANDIDATE"
export PATH="$TC:$PATH"

RESULT=()
ok()   { echo "  [OK]   $*"; RESULT+=("OK    $*"); }
warn() { echo "  [WARN] $*"; RESULT+=("WARN  $*"); }
info() { echo "  [INFO] $*"; }
stop() { echo "  [STOP] $*"; echo "=== RC4 BUILD STOPPED (nothing outside the new R44 folder was changed) ==="; exit 1; }
section() { echo; echo "== $* =="; }
trap 'echo "  [FAIL] line $LINENO: $BASH_COMMAND"; echo "=== RC4 BUILD FAILED ==="' ERR

echo "=== YUMI AI RC4 build $(date -u +%Y-%m-%dT%H:%M:%SZ) ==="

section "1. Preflight"
[ "$(node -v 2>/dev/null)" = "v24.22.1" ] || stop "toolchain node v24.22.1 not found at $TC"
[ -x "$PNPM" ] && [ "$("$PNPM" -v)" = "12.15.0" ] || stop "pnpm 12.15.0 not found at $PNPM"
[ -f "$R33/package.json" ] || stop "R33 source not found: $R33"
if [ ! -f "$RC3STAGE/package.json" ]; then
  echo "  RC3 stage candidates:"; ls -d "$B"/*RC3*/stage 2>/dev/null || true
  stop "RC3 stage not found: $RC3STAGE (re-run with RC3STAGE=<path> if it is elsewhere)"
fi
grep -q '"name": "yumi-ai"' "$RC3STAGE/package.json" || stop "RC3 stage package.json is not yumi-ai"
[ -f "$RC3STAGE/dist/yumi-path-shim.mjs" ] && [ -f "$RC3STAGE/yumi.mjs" ] && [ -d "$RC3STAGE/yumi-shims" ] || stop "RC3 stage is missing its RC3 files"
[ -d "$RC3STAGE/node_modules/@openclaw/ai" ] || stop "RC3 stage has no bundled @openclaw/ai"
[ ! -e "$OUT" ] || stop "$OUT already exists (never overwrite) — rename or remove it first"
[ ! -e "$WINOUT" ] || stop "$WINOUT already exists (never overwrite)"
[ -d "$WIN" ] || stop "release folder not found: $WIN"
FREE_GB=$(( $(df --output=avail -k "$HOME" | tail -1) / 1048576 ))
[ "$FREE_GB" -ge 12 ] || stop "only ${FREE_GB} GB free in WSL; need 12 GB"
ok "toolchain, R33 source, RC3 stage, ${FREE_GB} GB free"
mkdir -p "$OUT"/{source,stage,smoke,pack}
exec > >(tee -a "$OUT/report.log") 2>&1

section "2. Copy R33 source (without node_modules/dist)"
tar -C "$R33" --exclude=node_modules --exclude=./dist --exclude=./.artifacts -cf - . | tar -C "$OUT/source" -xf -
ok "copied to $OUT/source"

section "3. Install dependencies (offline store)"
cd "$OUT/source"
"$PNPM" install --frozen-lockfile --prefer-offline --ignore-scripts --store-dir "$STORE" > "$OUT/pnpm-install.log" 2>&1 || { tail -20 "$OUT/pnpm-install.log"; stop "pnpm install failed"; }
ok "dependencies installed"

section "4. Apply L2 patch (check first, then apply)"
python3 "$KIT/apply-l2.py" --source "$OUT/source" --check || stop "patch anchors do not match this source — send this output to Claude"
python3 "$KIT/apply-l2.py" --source "$OUT/source"
grep -q 'yumi-ai' "$OUT/source/src/infra/openclaw-root.ts" || warn "R33 change not visible in openclaw-root.ts"
grep -q 'licence.yumiservices.com' "$OUT/source/src/yumi/licence/config.ts" || stop "licence config missing"
ok "L2 applied (licence module, 6 gates, dashboard lock screen, yumi activate/licence, RC2 fix, help branding)"

section "5. Build (about 5 minutes)"
YUMI_CLI=1 YUMI_VERSION=1.0.0 "$PNPM" run build > "$OUT/build.log" 2>&1 || { tail -30 "$OUT/build.log"; stop "build failed"; }
ok "engine built"
YUMI_CLI=1 YUMI_VERSION=1.0.0 "$PNPM" run ui:build > "$OUT/ui-build.log" 2>&1 || { tail -30 "$OUT/ui-build.log"; stop "dashboard build failed"; }
ok "dashboard built"
D="$OUT/source/dist"
[ -f "$D/index.js" ] || stop "dist/index.js missing"
shipped_has() { grep -rl "$1" "$D" --include=*.js --include=*.mjs 2>/dev/null | grep -v "/worker/" | grep -q .; }
shipped_has "licence.yumiservices.com" || stop "licence server address not in the build"
shipped_has "lnSpbh6AvmizV7RRYwJA3F6w1o06y490f82Rbd4iWrE" || stop "k1 key not in the build"
shipped_has "v6Y_HLWTAn-nLGEKcwwc7zHv49cZegq3nGszWCb0rPk" || stop "k2 key not in the build"
grep -rl "yumi-licence-gate" "$D/control-ui/assets" --include=*.js 2>/dev/null | grep -q . || stop "dashboard lock screen not in the build"
ok "build contains licence server, k1, k2 and the dashboard lock screen"
if grep -q "docs.openclaw.ai" "$D/cli-startup-metadata.json"; then warn "pre-rendered help still has OpenClaw docs links"; else ok "pre-rendered help: YUMI mode (no OpenClaw docs links)"; fi

section "6. Assemble RC4 stage from RC3 stage"
tar -C "$RC3STAGE" -cf - . | tar -C "$OUT/stage" -xf -
S="$OUT/stage"
rm -rf "$S/dist"
cp -a "$D" "$S/dist"
cp "$RC3STAGE/dist/yumi-path-shim.mjs" "$S/dist/yumi-path-shim.mjs"
python3 - "$RC3STAGE/dist/index.js" "$S/dist/index.js" <<'PY'
import sys
old, new = sys.argv[1], sys.argv[2]
shim = [l for l in open(old, encoding="utf-8").read().split("\n") if "yumi-path-shim" in l]
assert len(shim) == 1, f"RC3 index.js shim import lines: {len(shim)}"
lines = open(new, encoding="utf-8").read().split("\n")
assert not any("yumi-path-shim" in l for l in lines), "new index.js already has the shim"
pos = 1 if lines and lines[0].startswith("#!") else 0
lines.insert(pos, shim[0])
open(new, "w", encoding="utf-8").write("\n".join(lines))
print("  shim import inserted at line", pos + 1)
PY
AI="$S/node_modules/@openclaw/ai"
rm -rf "$AI/dist"
cp -a "$OUT/source/packages/ai/dist" "$AI/dist"
info "bundled @openclaw/ai dist files: $(find "$AI/dist" -type f | wc -l)"
python3 - "$S/docs/reference/templates/AGENTS.md" "$KIT/rc4/agents-facts-licence.txt" <<'PY'
import sys
path, add = sys.argv[1], open(sys.argv[2], encoding="utf-8").read().rstrip("\n")
t = open(path, encoding="utf-8").read()
head = "## YUMI AI facts (always follow)"
assert t.count(head) == 1, "YUMI AI facts section not found once"
start = t.index(head)
nxt = t.find("\n## ", start + len(head))
end = len(t) if nxt == -1 else nxt
section = t[start:end].rstrip("\n")
t = t[:start] + section + "\n" + add + "\n" + t[end:]
open(path, "w", encoding="utf-8").write(t)
print("  licence facts added to AGENTS.md")
PY
cat "$KIT/rc4/readme-licence.md" >> "$S/README.md"
ok "stage = RC3 + new dist (with RC3 safety shim) + new @openclaw/ai dist + licence facts + README activation"

section "7. Pack"
cd "$S"
npm pack --ignore-scripts --pack-destination "$OUT/pack" > "$OUT/pack.log" 2>&1 || { tail -20 "$OUT/pack.log"; stop "npm pack failed"; }
TGZ="$OUT/pack/yumi-ai-1.0.0.tgz"
[ -f "$TGZ" ] || stop "package not created"
SHA=$(sha256sum "$TGZ" | awk '{print toupper($1)}')
ok "packed: $(du -h "$TGZ" | cut -f1), SHA256 $SHA"

section "8. Install the package like a customer (isolated test folder) and smoke-test it"
P="$OUT/smoke/prefix"; H="$OUT/smoke/home"; mkdir -p "$P" "$H"
npm install -g --prefix "$P" --no-audit --no-fund "$TGZ" > "$OUT/smoke-install.log" 2>&1 || { tail -20 "$OUT/smoke-install.log"; stop "test install of the package failed"; }
[ -x "$P/bin/yumi" ] || stop "yumi command missing after test install"
ok "test install done ($P)"
run() { env -i HOME="$H" PATH="$P/bin:$TC:/usr/bin:/bin" LANG=C.UTF-8 NO_COLOR=1 "$P/bin/yumi" "$@" 2>&1 || true; }
V=$(run --version | tail -1); echo "    $V"
echo "$V" | grep -q "YUMI AI 1.0.0" && ok "version: $V" || warn "version line: $V"
L=$(run licence); echo "$L" | sed 's/^/    /'
echo "$L" | grep -q "Activate YUMI AI" && ok "licence status on a fresh install = not activated" || stop "licence status unexpected"
HELP=$(run --help)
echo "$HELP" | grep -q "activate" && echo "$HELP" | grep -q "licence" && ok "help lists activate + licence" || warn "help does not list the licence commands"
GH=$(run gateway --help)
if echo "$GH" | grep -q "docs.openclaw.ai"; then warn "gateway help still shows docs.openclaw.ai"; else ok "help: no OpenClaw docs links"; fi
echo "$GH" | grep -q "^Usage: yumi" && ok "help usage line says yumi" || warn "help usage line: $(echo "$GH" | grep '^Usage' | head -1)"
echo
read -r -s -p ">>> Optional live check: paste a TEST licence key (Enter = skip): " KEY; echo
if [ -n "${KEY:-}" ]; then
  A=$(env -i HOME="$H" PATH="$P/bin:$TC:/usr/bin:/bin" LANG=C.UTF-8 NO_COLOR=1 YUMI_ACTIVATE_KEY="$KEY" bash -c '"$0" activate "$YUMI_ACTIVATE_KEY"' "$P/bin/yumi" 2>&1 || true)
  unset KEY
  echo "$A" | sed 's/YUMI-[0-9A-Z-]*/YUMI-<hidden>/g; s/^/    /'
  echo "$A" | grep -q "✔" && ok "live activation against licence.yumiservices.com with the built-in keys" || warn "live activation did not succeed"
  C=$(run licence check); echo "$C" | sed 's/^/    /'
  D2=$(run licence deactivate --yes); echo "$D2" | sed 's/^/    /'
  echo "$D2" | grep -q "✔" && ok "deactivated again (seat freed)" || warn "deactivate did not confirm"
else
  info "live check skipped"
fi

section "9. Copy to Windows"
mkdir -p "$WINOUT"
cp "$TGZ" "$WINOUT/"
echo "$SHA  yumi-ai-1.0.0.tgz" > "$WINOUT/SHA256.txt"
(cd "$OUT/source" && git diff --stat 2>/dev/null; git status --short 2>/dev/null | head -40) > "$WINOUT/rc4-source-changes.txt" || true
cp "$KIT/apply-l2.py" "$WINOUT/"
ok "package copied: $WINOUT"

trap - ERR
echo
echo "=================== RC4 BUILD REPORT ==================="
printf '%s\n' "${RESULT[@]}"
echo "--------------------------------------------------------"
echo "RC4 package : $WINOUT\\yumi-ai-1.0.0.tgz"
echo "SHA256      : $SHA"
echo "Work folder : $OUT (report.log, build logs)"
echo "=== RC4 BUILD COMPLETE ==="
cp "$OUT/report.log" "$WINOUT/report.log" 2>/dev/null || true
