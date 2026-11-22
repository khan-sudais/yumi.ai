// R51 test registry (runs inside Windows Sandbox; Node built-ins only).
//   node r51-registry.mjs prepare <yumi-ai-1.1.0.tgz> <regDir> <next-version>
//        -> the release file exactly as given, plus <next-version> (same content, new version number)
//   node r51-registry.mjs serve <regDir> <upstream-registry> <port>
//        -> yumi-ai from <regDir> (dist-tags.latest = <regDir>/latest.txt, read on every request);
//           every other package is redirected to <upstream-registry> (China mirror or npmjs.org).
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const TAR = process.platform === "win32" ? "C:\\Windows\\System32\\tar.exe" : "tar";
const [mode, a, b, c] = process.argv.slice(2);

function meta(pkg, v) {
  return {
    name: pkg.name,
    version: v,
    bin: pkg.bin,
    dependencies: pkg.dependencies,
    optionalDependencies: pkg.optionalDependencies,
    bundleDependencies: pkg.bundleDependencies,
    engines: pkg.engines,
  };
}

if (mode === "prepare") {
  const src = path.resolve(a);
  const reg = path.resolve(b);
  const next = String(c);
  fs.mkdirSync(reg, { recursive: true });
  const dir = path.join(reg, "work");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  execFileSync(TAR, ["-xzf", src, "-C", dir]);
  const pj = path.join(dir, "package", "package.json");
  const pkg = JSON.parse(fs.readFileSync(pj, "utf8"));
  const release = pkg.version;
  fs.copyFileSync(src, path.join(reg, `yumi-ai-${release}.tgz`));
  fs.writeFileSync(path.join(reg, `${release}.json`), JSON.stringify(meta(pkg, release)));
  console.log(`prepared ${release} (the release file, unchanged)`);
  pkg.version = next;
  fs.writeFileSync(pj, JSON.stringify(pkg, null, 2));
  execFileSync(TAR, ["-czf", path.join(reg, `yumi-ai-${next}.tgz`), "-C", dir, "package"]);
  fs.writeFileSync(path.join(reg, `${next}.json`), JSON.stringify(meta(pkg, next)));
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`prepared ${next} (same content, new version number)`);
  fs.writeFileSync(path.join(reg, "latest.txt"), release);
} else if (mode === "serve") {
  const reg = path.resolve(a);
  const upstream = String(b).replace(/\/+$/, "");
  const port = Number(c);
  const versions = {};
  for (const f of fs.readdirSync(reg).filter((x) => /^yumi-ai-.+\.tgz$/.test(x))) {
    const v = f.slice("yumi-ai-".length, -".tgz".length);
    const integrity = `sha512-${createHash("sha512").update(fs.readFileSync(path.join(reg, f))).digest("base64")}`;
    const m = JSON.parse(fs.readFileSync(path.join(reg, `${v}.json`), "utf8"));
    versions[v] = { ...m, dist: { tarball: `http://127.0.0.1:${port}/yumi-ai/-/${f}`, integrity } };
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
  console.error("usage: prepare <release.tgz> <regDir> <next-version> | serve <regDir> <upstream> <port>");
  process.exit(2);
}
