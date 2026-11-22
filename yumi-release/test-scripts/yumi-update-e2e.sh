#!/usr/bin/env bash
# End-to-end test of `yumi update` with real npm installs (Linux; no background service involved).
#
#   bash yumi-release/test-scripts/yumi-update-e2e.sh <work-dir> <yumi-ai-1.1.0-rc.1.tgz> <yumi-ai-1.1.0-rc.2.tgz>
#
# A local test registry serves the two YUMI packages plus a broken rc.3 made from rc.2 (its `yumi --version`
# fails); every other package is redirected to registry.npmjs.org. Steps:
#   1. install rc.1 like a customer   2. `yumi update --yes` -> rc.2   3. offer rc.3 -> update fails, rc.2 put back
#   4. `yumi update --check` says up to date.   Never overwrites: <work-dir> must not exist.
set -Eeuo pipefail
W="${1:?usage: yumi-update-e2e.sh <work-dir> <rc1.tgz> <rc2.tgz>}"
RC1="$(cd "$(dirname "$2")" && pwd)/$(basename "$2")"
RC2="$(cd "$(dirname "$3")" && pwd)/$(basename "$3")"
[ ! -e "$W" ] || { echo "[STOP] $W exists"; exit 1; }
mkdir -p "$W"/{reg,prefix,home,state,rc3}
W="$(cd "$W" && pwd)"
PASS=0; FAIL=0
ok() { echo "  [PASS] $*"; PASS=$((PASS + 1)); }
bad() { echo "  [FAIL] $*"; FAIL=$((FAIL + 1)); }

echo "== 0. Broken rc.3 (same as rc.2, but yumi --version exits with an error)"
tar -xzf "$RC2" -C "$W/rc3"
node -e 'const f=process.argv[1];const p=JSON.parse(require("fs").readFileSync(f,"utf8"));p.version="1.1.0-rc.3";require("fs").writeFileSync(f,JSON.stringify(p,null,2))' "$W/rc3/package/package.json"
sed -i '2i if (process.argv.includes("--version")) { console.error("broken on purpose"); process.exit(1); }' "$W/rc3/package/yumi.mjs"
( cd "$W/rc3/package" && npm pack --ignore-scripts --pack-destination "$W/rc3" --silent >/dev/null )
cp "$RC1" "$RC2" "$W/rc3/yumi-ai-1.1.0-rc.3.tgz" "$W/reg/"

cat > "$W/registry.mjs" <<'EOF'
// Test registry: yumi-ai from local files, everything else redirected to registry.npmjs.org.
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
const dir = process.argv[2];
const latestFile = path.join(dir, "latest.txt");
const server = http.createServer((req, res) => {
  const base = `http://127.0.0.1:${server.address().port}`;
  const url = decodeURIComponent(req.url.split("?")[0]);
  const tgz = url.match(/^\/yumi-ai\/-\/(yumi-ai-[^/]+\.tgz)$/);
  if (tgz) {
    res.writeHead(200, { "content-type": "application/octet-stream" });
    return fs.createReadStream(path.join(dir, tgz[1])).pipe(res);
  }
  if (url === "/yumi-ai") {
    const versions = {};
    for (const f of fs.readdirSync(dir).filter((f) => f.endsWith(".tgz"))) {
      const v = f.slice("yumi-ai-".length, -4);
      const buf = fs.readFileSync(path.join(dir, f));
      const pkg = JSON.parse(fs.readFileSync(path.join(dir, `${v}.json`), "utf8"));
      versions[v] = { ...pkg, dist: { tarball: `${base}/yumi-ai/-/${f}`, integrity: `sha512-${createHash("sha512").update(buf).digest("base64")}` } };
    }
    res.writeHead(200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ name: "yumi-ai", "dist-tags": { latest: fs.readFileSync(latestFile, "utf8").trim() }, versions }));
  }
  res.writeHead(302, { location: `https://registry.npmjs.org${req.url}` });
  res.end();
});
server.listen(0, "127.0.0.1", () => fs.writeFileSync(path.join(dir, "port.txt"), String(server.address().port)));
EOF
for f in "$W"/reg/*.tgz; do
  v=$(basename "$f" .tgz); v=${v#yumi-ai-}
  tar -xOzf "$f" package/package.json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const p=JSON.parse(s);delete p.scripts;process.stdout.write(JSON.stringify({name:p.name,version:p.version,bin:p.bin,dependencies:p.dependencies,optionalDependencies:p.optionalDependencies,bundleDependencies:p.bundleDependencies,engines:p.engines}))})' > "$W/reg/$v.json"
done
echo "1.1.0-rc.1" > "$W/reg/latest.txt"
node "$W/registry.mjs" "$W/reg" & REG_PID=$!
trap 'kill $REG_PID 2>/dev/null || true' EXIT
for i in $(seq 1 50); do [ -s "$W/reg/port.txt" ] && break; sleep 0.1; done
REG="http://127.0.0.1:$(cat "$W/reg/port.txt")"
echo "   test registry: $REG"

P="$W/prefix"
yumi() { env HOME="$W/home" YUMI_STATE_DIR="$W/state" YUMI_UPDATE_REGISTRIES="$REG" NO_COLOR=1 "$P/bin/yumi" "$@" 2>&1; }
installed() { node -p "require('$P/lib/node_modules/yumi-ai/package.json').version"; }

echo "== 1. Install 1.1.0-rc.1 like a customer"
start=$(date +%s)
npm install -g "yumi-ai@1.1.0-rc.1" --registry="$REG" --prefix "$P" --no-audit --no-fund > "$W/install.log" 2>&1 \
  && ok "installed in $(( $(date +%s) - start ))s" || { tail -15 "$W/install.log"; bad "install"; exit 1; }
[ "$(installed)" = "1.1.0-rc.1" ] && ok "version rc.1" || bad "version $(installed)"

echo "== 2. yumi update --yes  (rc.1 -> rc.2)"
echo "1.1.0-rc.2" > "$W/reg/latest.txt"
yumi update --check | sed 's/^/     /'
start=$(date +%s)
OUT2=$(yumi update --yes); echo "$OUT2" | tail -6 | sed 's/^/     /'
echo "   took $(( $(date +%s) - start ))s"
[ "$(installed)" = "1.1.0-rc.2" ] && ok "installed version is rc.2" || bad "installed version $(installed)"
yumi --version | grep -q "YUMI AI 1.1.0-rc.2" && ok "yumi --version shows rc.2" || bad "version line: $(yumi --version | tail -1)"
echo "$OUT2" | grep -q "✔ YUMI AI 1.1.0-rc.2 is installed" && ok "success message" || bad "no success message"
grep -q "RESULT ok 1.1.0-rc.2" "$W/state/logs/yumi-update.log" && ok "update log: RESULT ok" || bad "update log"

echo "== 3. Broken rc.3 offered: update must fail and put rc.2 back"
echo "1.1.0-rc.3" > "$W/reg/latest.txt"
OUT3=$(yumi update --yes || true); echo "$OUT3" | tail -4 | sed 's/^/     /'
[ "$(installed)" = "1.1.0-rc.2" ] && ok "rc.2 is installed again" || bad "installed version $(installed)"
yumi --version | grep -q "YUMI AI 1.1.0-rc.2" && ok "yumi works (rc.2)" || bad "yumi does not work after rollback"
echo "$OUT3" | grep -q "The update did not work. YUMI AI 1.1.0-rc.2 is still installed" && ok "clear failure message" || bad "failure message"
grep -q "RESULT rolled-back" "$W/state/logs/yumi-update.log" && ok "update log: RESULT rolled-back" || bad "update log"

echo "== 4. Up to date"
echo "1.1.0-rc.2" > "$W/reg/latest.txt"
yumi update --check | grep -q "YUMI AI 1.1.0-rc.2 is already installed" && ok "up to date message" || bad "up to date"

echo "== RESULT: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
