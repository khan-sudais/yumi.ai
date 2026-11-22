// R50 test registry (runs inside Windows Sandbox; Node built-ins only).
//   node r50-registry.mjs prepare <yumi-ai-1.1.0-rc.1.tgz> <regDir>
//        -> rc.1 (the file as given), rc.2 and rc.3 (same content, new version), rc.4 (broken: `yumi --version` fails)
//   node r50-registry.mjs serve <regDir> <upstream-registry> <port>
//        -> yumi-ai from <regDir> (dist-tags.latest = <regDir>/latest.txt, read on every request);
//           every other package is redirected to <upstream-registry> (China mirror or npmjs.org).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const TAR = process.platform === "win32" ? "C:\\Windows\\System32\\tar.exe" : "tar";
const [mode, a, b, c] = process.argv.slice(2);

if (mode === "prepare") {
  const src = path.resolve(a);
  const reg = path.resolve(b);
  fs.mkdirSync(reg, { recursive: true });
  for (const [v, broken] of [
    ["1.1.0-rc.1", false],
    ["1.1.0-rc.2", false],
    ["1.1.0-rc.3", false],
    ["1.1.0-rc.4", true],
  ]) {
    const out = path.join(reg, `yumi-ai-${v}.tgz`);
    const dir = path.join(reg, `work-${v}`);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    execFileSync(TAR, ["-xzf", src, "-C", dir]);
    const pj = path.join(dir, "package", "package.json");
    const pkg = JSON.parse(fs.readFileSync(pj, "utf8"));
    if (v === "1.1.0-rc.1") {
      if (pkg.version !== v) throw new Error(`expected ${v}, the file is ${pkg.version}`);
      fs.copyFileSync(src, out);
    } else {
      pkg.version = v;
      fs.writeFileSync(pj, JSON.stringify(pkg, null, 2));
      if (broken) {
        const y = path.join(dir, "package", "yumi.mjs");
        const lines = fs.readFileSync(y, "utf8").split("\n");
        lines.splice(1, 0, 'if (process.argv.includes("--version")) { console.error("broken on purpose"); process.exit(1); }');
        fs.writeFileSync(y, lines.join("\n"));
      }
      execFileSync(TAR, ["-czf", out, "-C", dir, "package"]);
    }
    const meta = {
      name: pkg.name,
      version: v,
      bin: pkg.bin,
      dependencies: pkg.dependencies,
      optionalDependencies: pkg.optionalDependencies,
      bundleDependencies: pkg.bundleDependencies,
      engines: pkg.engines,
    };
    fs.writeFileSync(path.join(reg, `${v}.json`), JSON.stringify(meta));
    fs.rmSync(dir, { recursive: true, force: true });
    console.log(`prepared ${v}${broken ? " (broken on purpose)" : ""}`);
  }
  fs.writeFileSync(path.join(reg, "latest.txt"), "1.1.0-rc.1");
} else if (mode === "serve") {
  const reg = path.resolve(a);
  const upstream = String(b).replace(/\/+$/, "");
  const port = Number(c);
  const versions = {};
  for (const f of fs.readdirSync(reg).filter((x) => /^yumi-ai-.+\.tgz$/.test(x))) {
    const v = f.slice("yumi-ai-".length, -".tgz".length);
    const integrity = `sha512-${createHash("sha512").update(fs.readFileSync(path.join(reg, f))).digest("base64")}`;
    const meta = JSON.parse(fs.readFileSync(path.join(reg, `${v}.json`), "utf8"));
    versions[v] = { ...meta, dist: { tarball: `http://127.0.0.1:${port}/yumi-ai/-/${f}`, integrity } };
  }
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent(req.url.split("?")[0]);
    const tgz = url.match(/^\/yumi-ai\/-\/(yumi-ai-[^/]+\.tgz)$/);
    if (tgz && fs.existsSync(path.join(reg, tgz[1]))) {
      res.writeHead(200, { "content-type": "application/octet-stream" });
      fs.createReadStream(path.join(reg, tgz[1])).pipe(res);
      return;
    }
    if (url === "/yumi-ai") {
      const latest = fs.readFileSync(path.join(reg, "latest.txt"), "utf8").trim();
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ name: "yumi-ai", "dist-tags": { latest }, versions }));
      return;
    }
    res.writeHead(302, { location: upstream + req.url });
    res.end();
  });
  server.listen(port, "127.0.0.1", () => console.log(`test registry on http://127.0.0.1:${port} (others -> ${upstream})`));
} else {
  console.error("usage: prepare <rc1.tgz> <regDir> | serve <regDir> <upstream> <port>");
  process.exit(2);
}
