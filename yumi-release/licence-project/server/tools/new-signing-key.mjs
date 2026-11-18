// Creates an Ed25519 signing key pair for the licence server.
//   node tools/new-signing-key.mjs <out-dir> <key-id>      e.g.  node tools/new-signing-key.mjs keys k1
// Writes <key-id>.private.pem (keep secret; chmod 600) and <key-id>.public.txt (goes into the YUMI build).
// Never overwrites an existing key.
import { generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const [outDir, kid] = process.argv.slice(2);
if (!outDir || !/^[a-z0-9-]{1,16}$/.test(kid || "")) {
  console.error("usage: node tools/new-signing-key.mjs <out-dir> <key-id like k1>");
  process.exit(2);
}
mkdirSync(outDir, { recursive: true, mode: 0o700 });
const privFile = join(outDir, `${kid}.private.pem`);
const pubFile = join(outDir, `${kid}.public.txt`);
if (existsSync(privFile) || existsSync(pubFile)) {
  console.error(`refusing: ${privFile} or ${pubFile} already exists`);
  process.exit(1);
}
const { privateKey, publicKey } = generateKeyPairSync("ed25519");
const der = publicKey.export({ format: "der", type: "spki" });
const rawPub = der.subarray(der.length - 32).toString("base64url");
writeFileSync(privFile, privateKey.export({ format: "pem", type: "pkcs8" }), { mode: 0o600, flag: "wx" });
writeFileSync(pubFile, `${kid} ${rawPub}\n`, { mode: 0o644, flag: "wx" });
console.log(`created ${privFile} (SECRET) and ${pubFile}`);
console.log(`public key for the YUMI build:  ${kid} = ${rawPub}`);
