#!/usr/bin/env bash
# YUMI AI package builder (1.1 and later). Run from a BUILT yumi.ai tree (pnpm run build + pnpm run ui:build done).
#
#   bash yumi-release/build/yumi-package.sh <out-dir> [version]
#
# Base = the published yumi-ai@1.0.0 file from npmjs.org (checked against npm's fingerprint). It already has the
# YUMI-adjusted skills, scripts and the bundled @openclaw/ai + chrome-devtools-mcp. On top of it:
#   dist/            <- this tree's build (+ the YUMI safety shim, re-inserted first in dist/index.js)
#   package.json, README.md, yumi.mjs, yumi-shims/, docs/reference/templates/AGENTS.md  <- yumi-release/package-files
#   skills/yumi-setup, custodian-skills/yumi-setup  <- this tree
# Then npm pack, install the result into a private test folder and smoke-test it.
# Never overwrites: <out-dir> must not exist. YUMI_BASE_TGZ=<file> reuses a downloaded yumi-ai-1.0.0.tgz.
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
PF="$ROOT/yumi-release/package-files"
OUT="${1:?usage: yumi-package.sh <out-dir> [version]}"
VERSION="${2:-$(node -p "require('$PF/package.json').version")}"
BASE_VERSION="1.0.0"

ok() { echo "  [OK]   $*"; }
stop() { echo "  [STOP] $*"; echo "=== PACKAGE NOT BUILT (only $OUT was written) ==="; exit 1; }
trap 'echo "  [FAIL] line $LINENO: $BASH_COMMAND"' ERR

echo "=== YUMI AI package $VERSION ($(date -u +%Y-%m-%dT%H:%M:%SZ)) ==="
[[ "$VERSION" =~ ^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$ ]] || stop "version must look like 1.1.0 or 1.1.0-rc.1"
[ ! -e "$OUT" ] || stop "$OUT already exists (never overwrite)"
[ -f "$ROOT/dist/index.js" ] || stop "dist/index.js missing: build first (pnpm run build)"
[ -f "$ROOT/dist/control-ui/index.html" ] || stop "dashboard missing: pnpm run ui:build"
for f in package.json README.md yumi.mjs dist/yumi-path-shim.mjs docs/reference/templates/AGENTS.md; do
  [ -e "$PF/$f" ] || stop "package-files/$f missing"
done
[ -d "$ROOT/skills/yumi-setup" ] && [ -d "$ROOT/custodian-skills/yumi-setup" ] || stop "yumi-setup skills missing"
mkdir -p "$OUT"/{base,stage,pack,smoke}
OUT="$(cd "$OUT" && pwd)"
ok "tree built, package files present"

echo "== 1. Base: yumi-ai@$BASE_VERSION from npmjs.org"
BASE_TGZ="$OUT/base/yumi-ai-$BASE_VERSION.tgz"
if [ -n "${YUMI_BASE_TGZ:-}" ]; then
  cp "$YUMI_BASE_TGZ" "$BASE_TGZ"   # reuse a downloaded copy; its fingerprint is still checked below
else
  ( cd "$OUT/base" && npm pack "yumi-ai@$BASE_VERSION" --registry=https://registry.npmjs.org --silent >/dev/null )
fi
WANT=$(npm view "yumi-ai@$BASE_VERSION" dist.integrity --registry=https://registry.npmjs.org)
GOT="sha512-$(openssl dgst -sha512 -binary "$BASE_TGZ" | base64 -w0)"
[ "$WANT" = "$GOT" ] || stop "base file fingerprint does not match npm ($GOT)"
tar -xzf "$BASE_TGZ" -C "$OUT/stage" --strip-components=1
S="$OUT/stage"
ok "base $BASE_VERSION unpacked, fingerprint matches npm"

echo "== 2. Replace the engine build (dist)"
SHIM_LINE=$(grep -m1 "yumi-path-shim" "$S/dist/index.js") || stop "base dist/index.js has no safety shim line"
rm -rf "$S/dist"
cp -a "$ROOT/dist" "$S/dist"
cp "$PF/dist/yumi-path-shim.mjs" "$S/dist/yumi-path-shim.mjs"
python3 - "$S/dist/index.js" "$SHIM_LINE" <<'PY'
import sys
path, shim = sys.argv[1], sys.argv[2]
lines = open(path, encoding="utf-8").read().split("\n")
assert not any("yumi-path-shim" in l for l in lines), "new dist/index.js already has the shim"
pos = 1 if lines and lines[0].startswith("#!") else 0
lines.insert(pos, shim)
open(path, "w", encoding="utf-8").write("\n".join(lines))
PY
ok "dist replaced; safety shim first in dist/index.js"

echo "== 3. YUMI package files and skills"
node -e '
const fs = require("fs");
const p = JSON.parse(fs.readFileSync(process.argv[1], "utf8"));
p.version = process.argv[3];
// npm refuses to publish a package marked private (EPRIVATE, seen with 1.0.0); the file we test is the file we publish.
delete p.private;
fs.writeFileSync(process.argv[2], JSON.stringify(p, null, 2) + "\n");
' "$PF/package.json" "$S/package.json" "$VERSION"
cp "$PF/README.md" "$PF/yumi.mjs" "$S/"
rm -rf "$S/yumi-shims" && cp -a "$PF/yumi-shims" "$S/yumi-shims"
cp "$PF/docs/reference/templates/AGENTS.md" "$S/docs/reference/templates/AGENTS.md"
rm -rf "$S/skills/yumi-setup" "$S/custodian-skills/yumi-setup"
cp -a "$ROOT/skills/yumi-setup" "$S/skills/yumi-setup"
cp -a "$ROOT/custodian-skills/yumi-setup" "$S/custodian-skills/yumi-setup"
ok "package.json ($VERSION), README, yumi.mjs, shims, AGENTS template, yumi-setup skills"

echo "== 4. Content checks"
has() { grep -rlq --include=*.js --include=*.mjs "$1" "$S/dist" 2>/dev/null; }
has "licence.yumiservices.com" || stop "licence server address missing from the build"
has "lnSpbh6AvmizV7RRYwJA3F6w1o06y490f82Rbd4iWrE" || stop "licence key k1 missing"
has "v6Y_HLWTAn-nLGEKcwwc7zHv49cZegq3nGszWCb0rPk" || stop "licence key k2 missing"
has "yumi.update.run" || stop "update method missing"
has "yumi-update-helper.mjs" || stop "update helper missing"
grep -rlq "yumi-licence-gate" "$S/dist/control-ui/assets" || stop "dashboard licence/update screen missing"
grep -q 'OPENCLAW_NO_AUTO_UPDATE = "1"' "$S/yumi.mjs" || stop "launcher does not turn off upstream updates"
for ext in feishu whatsapp tavily; do [ -d "$S/dist/extensions/$ext" ] || stop "bundled $ext missing"; done
ok "licence server + keys, updater, dashboard screens, launcher, Feishu/WhatsApp/Tavily present"

echo "== 5. Pack"
( cd "$S" && npm pack --ignore-scripts --pack-destination "$OUT/pack" --silent >/dev/null )
TGZ="$OUT/pack/yumi-ai-$VERSION.tgz"
[ -f "$TGZ" ] || stop "npm pack did not produce $TGZ"
INTEGRITY="sha512-$(openssl dgst -sha512 -binary "$TGZ" | base64 -w0)"
UNPACKED=$(tar -tzvf "$TGZ" | awk '{s+=$3} END {print s}')
[ "$UNPACKED" -lt 268435456 ] || stop "unpacked size $UNPACKED bytes is over the China mirror's 256 MB limit"
ok "packed $(du -h "$TGZ" | cut -f1), unpacked $((UNPACKED / 1048576)) MB"
PJV=$(tar -xzOf "$TGZ" package/package.json | node -e 'const p=JSON.parse(require("fs").readFileSync(0,"utf8")); process.stdout.write(p.name+"@"+p.version+(("private" in p)?" PRIVATE":""))')
[ "$PJV" = "yumi-ai@$VERSION" ] || stop "packed package.json is $PJV (must be yumi-ai@$VERSION, not private)"
ok "package.json: $PJV, publishable (not marked private)"
echo "     SHA256 $(sha256sum "$TGZ" | awk '{print toupper($1)}')"
echo "     $INTEGRITY"

echo "== 6. Install like a customer (private test folder) and smoke-test"
P="$OUT/smoke/prefix"; H="$OUT/smoke/home"; mkdir -p "$P" "$H"
npm install -g --prefix "$P" --no-audit --no-fund "$TGZ" > "$OUT/smoke/install.log" 2>&1 || { tail -20 "$OUT/smoke/install.log"; stop "test install failed"; }
run() { env -i HOME="$H" PATH="$P/bin:$(dirname "$(command -v node)"):/usr/bin:/bin" LANG=C.UTF-8 NO_COLOR=1 "$P/bin/yumi" "$@" 2>&1 || true; }
V=$(run --version | tail -1)
echo "$V" | grep -q "YUMI AI $VERSION" || stop "version line: $V"
ok "yumi --version: $V"
L=$(run licence | head -3); echo "$L" | sed 's/^/     /'
echo "$L" | grep -q "Activate YUMI AI" || stop "licence status not as expected"
ok "licence: not activated (expected in a fresh folder)"
U=$(run update --help); echo "$U" | grep -q "Update YUMI AI to the newest version" || stop "yumi update command missing: $U"
ok "yumi update command present"
echo "=== PACKAGE READY: $TGZ ==="
