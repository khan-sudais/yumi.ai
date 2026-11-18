// Entry point. Config comes from environment variables (see .env.example).
import { createPrivateKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { createLicenceApp } from "./app.mjs";
import { createPool, dbConfigFromEnv } from "./db.mjs";

export function loadSigner(file, kid) {
  if (!file || !kid) throw new Error("SIGNING_KEY_FILE and SIGNING_KEY_ID must be set");
  const privateKey = createPrivateKey(readFileSync(file, "utf8"));
  if (privateKey.asymmetricKeyType !== "ed25519") throw new Error("signing key must be Ed25519");
  return { privateKey, kid };
}

const env = process.env;
const signer = loadSigner(env.SIGNING_KEY_FILE, env.SIGNING_KEY_ID);
const pool = createPool(dbConfigFromEnv(env));
await pool.query("SELECT 1");
const server = createLicenceApp({
  pool,
  signer,
  issuer: env.ISSUER || "yumi-licence",
  trustProxy: env.TRUST_PROXY === "1",
});
const host = env.LISTEN_HOST || "127.0.0.1";
const port = Number(env.LISTEN_PORT || 8787);
server.listen(port, host, () => console.log(`[licence-api] listening on http://${host}:${port} (key ${signer.kid})`));

const shutdown = () => {
  server.close(() => pool.end().finally(() => process.exit(0)));
  setTimeout(() => process.exit(0), 5000).unref();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
