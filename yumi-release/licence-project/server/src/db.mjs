import mysql from "mysql2/promise";

export function createPool(cfg) {
  const pool = mysql.createPool({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    socketPath: cfg.socketPath || undefined,
    waitForConnections: true,
    connectionLimit: cfg.connectionLimit ?? 10,
    timezone: "Z",
    charset: "utf8mb4",
    supportBigNumbers: true,
    bigNumberStrings: false,
  });
  // Every connection works in UTC so CURRENT_TIMESTAMP and JS dates agree.
  pool.pool.on("connection", (conn) => {
    conn.query("SET time_zone = '+00:00'");
  });
  return pool;
}

export function dbConfigFromEnv(env = process.env) {
  return {
    host: env.DB_HOST || "127.0.0.1",
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME || "yumi_licence",
    socketPath: env.DB_SOCKET || undefined,
  };
}

export async function loadReasons(q) {
  const [rows] = await q.query("SELECT code, title, message FROM reasons");
  return new Map(rows.map((r) => [r.code, r]));
}

export async function loadSettings(q) {
  const [rows] = await q.query("SELECT name, value FROM settings");
  return new Map(rows.map((r) => [r.name, r.value]));
}

export async function audit(q, { actor, action, licenceId = null, deviceId = null, detail = null }) {
  await q.query("INSERT INTO audit_log (actor, action, licence_id, device_id, detail) VALUES (?, ?, ?, ?, ?)", [
    actor,
    action,
    licenceId,
    deviceId,
    detail === null ? null : JSON.stringify(detail),
  ]);
}
