import { readFileSync, writeFileSync, renameSync, rmSync, existsSync } from 'node:fs';
import { gunzipSync, gzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
const [mode, src, dst] = process.argv.slice(2);
const PJ = 'package/package.json';
const sha = (b) => createHash('sha256').update(b).digest('hex');
function cstr(h, a, b) { const s = h.subarray(a, b); const z = s.indexOf(0); return s.subarray(0, z < 0 ? s.length : z).toString('utf8'); }
function readSize(h) {
  if (h[124] & 0x80) { let n = 0; for (let i = 125; i < 136; i++) n = n * 256 + h[i]; return n; }
  const s = cstr(h, 124, 136).trim(); return s ? parseInt(s, 8) : 0;
}
function parsePax(d) { const o = {}; let i = 0; const t = d.toString('utf8');
  while (i < t.length) { const sp = t.indexOf(' ', i); if (sp < 0) break; const len = parseInt(t.slice(i, sp), 10); if (!len) break;
    const rec = t.slice(sp + 1, i + len - 1); const eq = rec.indexOf('='); o[rec.slice(0, eq)] = rec.slice(eq + 1); i += len; }
  return o; }
function entries(tar) {
  const out = []; let off = 0; let pax = null; let longName = null;
  while (off + 512 <= tar.length) {
    const h = tar.subarray(off, off + 512);
    if (h.every((b) => b === 0)) return { list: out, tailOff: off };
    const type = String.fromCharCode(h[156] || 48);
    const size = readSize(h); const dataOff = off + 512; const next = dataOff + Math.ceil(size / 512) * 512;
    const data = tar.subarray(dataOff, dataOff + size);
    let name = cstr(h, 0, 100); const magic = cstr(h, 257, 263);
    if (magic.startsWith('ustar')) { const pre = cstr(h, 345, 500); if (pre) name = pre + '/' + name; }
    if (type === 'x') { pax = parsePax(data); }
    else if (type === 'L') { longName = cstr(data, 0, data.length); }
    else if (type !== 'g') {
      const ePax = pax; if (pax && pax.path) name = pax.path; if (longName) name = longName; pax = null; longName = null;
      out.push({ name, type, off, size, dataOff, next, pax: ePax });
    }
    if (next > tar.length) throw new Error('truncated tar');
    off = next;
  }
  throw new Error('tar end marker not found');
}
function pjOf(tar) {
  const { list } = entries(tar); const hits = list.filter((e) => e.name === PJ);
  if (hits.length !== 1) throw new Error('expected exactly one ' + PJ + ', found ' + hits.length);
  const e = hits[0]; if (e.type !== '0' && e.type !== '\0') throw new Error(PJ + ' is not a regular file');
  return e;
}
function check(srcTar, dstTar) {
  const a = entries(srcTar).list, b = entries(dstTar).list;
  if (a.length !== b.length) throw new Error('entry count differs: ' + a.length + ' vs ' + b.length);
  let changed = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i], y = b[i];
    if (x.name !== y.name || x.type !== y.type) throw new Error('entry ' + i + ' differs: ' + x.name + ' / ' + y.name);
    const hx = Buffer.from(srcTar.subarray(x.off, x.off + 512)), hy = Buffer.from(dstTar.subarray(y.off, y.off + 512));
    const dx = srcTar.subarray(x.dataOff, x.dataOff + x.size), dy = dstTar.subarray(y.dataOff, y.dataOff + y.size);
    if (x.name === PJ) {
      changed++; hx.fill(0, 124, 136); hy.fill(0, 124, 136); hx.fill(0, 148, 156); hy.fill(0, 148, 156);
      if (!hx.equals(hy)) throw new Error('package.json header differs beyond size');
      const po = JSON.parse(dx.toString('utf8')), pn = JSON.parse(dy.toString('utf8'));
      if (!('private' in po)) throw new Error('the locked package.json has no private field (nothing to remove)');
      if ('private' in pn) throw new Error('the publish copy still has the private field');
      delete po.private;
      if (JSON.stringify(po) !== JSON.stringify(pn)) throw new Error('package.json differs beyond the private field');
      if (pn.name !== 'yumi-ai' || pn.version !== '1.0.0') throw new Error('package is ' + pn.name + '@' + pn.version);
      if (pn.publishConfig) {
        console.log('publishConfig: ' + JSON.stringify(pn.publishConfig));
        if (pn.publishConfig.provenance) throw new Error('publishConfig.provenance is set (only works from CI)');
        if (pn.publishConfig.registry && !/^https:\/\/registry\.npmjs\.org\/?$/.test(pn.publishConfig.registry)) throw new Error('publishConfig.registry points elsewhere');
      }
    } else if (!hx.equals(hy) || !dx.equals(dy)) throw new Error('file differs: ' + x.name);
  }
  if (changed !== 1) throw new Error('package.json not found exactly once');
  return a.length;
}
try {
  const srcTar = gunzipSync(readFileSync(src));
  if (mode === 'make') {
    if (existsSync(dst)) throw new Error('refusing to overwrite ' + dst);
    const e = pjOf(srcTar);
    if (e.pax && 'size' in e.pax) throw new Error('package.json has a pax size record');
    const oldBuf = srcTar.subarray(e.dataOff, e.dataOff + e.size); const oldText = oldBuf.toString('utf8');
    if (!Buffer.from(oldText, 'utf8').equals(oldBuf)) throw new Error('package.json is not plain UTF-8');
    const obj = JSON.parse(oldText);
    if (!('private' in obj)) throw new Error('the locked package.json has no private field');
    console.log('locked package.json has: "private": ' + JSON.stringify(obj.private));
    const re = /^[ \t]*"private"[ \t]*:[ \t]*(true|false|"[^"\n]*")[ \t]*,[ \t]*\r?\n/m;
    const count = (oldText.match(new RegExp(re.source, 'gm')) || []).length;
    let newText = count === 1 ? oldText.replace(re, '') : null;
    const want = { ...obj }; delete want.private;
    let ok = false; try { ok = newText !== null && JSON.stringify(JSON.parse(newText)) === JSON.stringify(want); } catch {}
    if (!ok) { newText = JSON.stringify(want, null, 2) + '\n'; console.log('(rewrote package.json with the same keys in the same order)'); }
    else console.log('removed exactly one line from package.json: the "private" line');
    const nb = Buffer.from(newText, 'utf8');
    const h = Buffer.from(srcTar.subarray(e.off, e.off + 512));
    if (h[124] & 0x80) throw new Error('unexpected base-256 size on package.json');
    h.fill(0, 124, 136); h.write(nb.length.toString(8).padStart(11, '0'), 124, 'ascii');
    h.fill(0x20, 148, 156); let s = 0; for (const b of h) s += b;
    h.fill(0, 148, 156); h.write(s.toString(8).padStart(6, '0'), 148, 'ascii'); h[154] = 0; h[155] = 0x20;
    const pad = Buffer.alloc((512 - (nb.length % 512)) % 512);
    const outTar = Buffer.concat([srcTar.subarray(0, e.off), h, nb, pad, srcTar.subarray(e.next)]);
    const part = dst + '.part'; rmSync(part, { force: true });
    writeFileSync(part, gzipSync(outTar, { level: 9 }));
    const n = check(srcTar, gunzipSync(readFileSync(part)));
    renameSync(part, dst);
    console.log('OK made publish copy: ' + n + ' entries, ' + (n - 1) + ' byte-identical to the locked RC4, only package.json changed');
  } else if (mode === 'verify') {
    const n = check(srcTar, gunzipSync(readFileSync(dst)));
    console.log('OK existing publish copy verified: ' + n + ' entries, only package.json differs (private removed)');
  } else throw new Error('usage: repack.mjs make|verify <locked.tgz> <publish.tgz>');
} catch (err) { console.error('FAIL ' + err.message); process.exit(1); }
