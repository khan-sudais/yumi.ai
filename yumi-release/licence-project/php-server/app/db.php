<?php
// Database helpers (PDO, UTC, exceptions) + audit + rate limits.
declare(strict_types=1);
defined('YUMI') || exit;

function db_connect(array $c): PDO
{
    $host = $c['host'] ?? 'localhost';
    $dsn = 'mysql:host=' . $host . ';port=' . (int) ($c['port'] ?? 3306) . ';dbname=' . $c['name'] . ';charset=utf8mb4';
    if (!empty($c['socket'])) $dsn = 'mysql:unix_socket=' . $c['socket'] . ';dbname=' . $c['name'] . ';charset=utf8mb4';
    $pdo = new PDO($dsn, $c['user'], $c['pass'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_STRINGIFY_FETCHES => false,
        PDO::ATTR_TIMEOUT => 10,
    ]);
    $pdo->exec("SET time_zone = '+00:00'");
    return $pdo;
}

function db(): PDO
{
    if (!Yumi::$pdo) Yumi::$pdo = db_connect(Yumi::$config['db']);
    return Yumi::$pdo;
}

function q(string $sql, array $args = []): PDOStatement
{
    $st = db()->prepare($sql);
    $st->execute($args);
    return $st;
}

function q_one(string $sql, array $args = []): ?array
{
    $r = q($sql, $args)->fetch();
    return $r === false ? null : $r;
}

function q_all(string $sql, array $args = []): array
{
    return q($sql, $args)->fetchAll();
}

function q_val(string $sql, array $args = [])
{
    $v = q($sql, $args)->fetchColumn();
    return $v === false ? null : $v;
}

/** UTC 'Y-m-d H:i:s' for a unix time. */
function dt(int $t): string
{
    return gmdate('Y-m-d H:i:s', $t);
}

/** DB DATETIME (UTC) -> unix seconds. */
function ts(?string $d): ?int
{
    if ($d === null || $d === '') return null;
    $t = strtotime($d . ' UTC');
    return $t === false ? null : $t;
}

function audit(string $actor, string $action, ?int $licenceId = null, ?int $deviceId = null, ?array $detail = null): void
{
    q('INSERT INTO audit_log (at, actor, action, licence_id, device_id, detail) VALUES (?, ?, ?, ?, ?, ?)', [
        dt(time()),
        mb_substr($actor, 0, 120),
        $action,
        $licenceId,
        $deviceId,
        $detail === null ? null : json_encode($detail, YUMI_JSON),
    ]);
}

/** Counts one hit; returns false when over the limit. */
function rate_hit(string $key, int $limit, int $windowSec): bool
{
    q('INSERT INTO rate_limits (k, hits, reset_at) VALUES (?, 1, ?)
       ON DUPLICATE KEY UPDATE hits = IF(reset_at <= UTC_TIMESTAMP(), 1, hits + 1),
                               reset_at = IF(reset_at <= UTC_TIMESTAMP(), VALUES(reset_at), reset_at)',
        [substr($key, 0, 120), dt(time() + $windowSec)]);
    if (random_int(1, 200) === 1) q('DELETE FROM rate_limits WHERE reset_at <= UTC_TIMESTAMP()');
    return (int) q_val('SELECT hits FROM rate_limits WHERE k = ?', [substr($key, 0, 120)]) <= $limit;
}

function rate_count(string $key): int
{
    return (int) (q_val('SELECT hits FROM rate_limits WHERE k = ? AND reset_at > UTC_TIMESTAMP()', [substr($key, 0, 120)]) ?? 0);
}

function load_settings(): array
{
    $out = [];
    foreach (q_all('SELECT name, value FROM settings') as $r) $out[$r['name']] = $r['value'];
    return $out;
}

function load_reasons(): array
{
    $out = [];
    foreach (q_all('SELECT code, title, message, sort_order FROM reasons ORDER BY sort_order, code') as $r) $out[$r['code']] = $r;
    return $out;
}

// ---------------------------------------------------------------- automatic upgrade of an existing database

const YUMI_SCHEMA_VERSION = 2;

function db_has_column(string $table, string $column): bool
{
    return (int) q_val('SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?', [$table, $column]) > 0;
}

/**
 * Brings a database made by an earlier version up to date. Only adds what is missing; never deletes or rewrites data.
 * Version 2 (S2): admin_users.role (existing admins become the main admin = "owner") and licences.key_enc
 * (encrypted copy of new licence keys, so they can be shown again). Safe to run on every admin request: one cheap read.
 */
function yumi_upgrade_schema(): void
{
    $v = (int) (q_val("SELECT value FROM settings WHERE name = 'schema_version'") ?? 1);
    if ($v >= YUMI_SCHEMA_VERSION) return;
    if (!db_has_column('admin_users', 'role')) {
        db()->exec("ALTER TABLE admin_users ADD COLUMN role VARCHAR(20) NOT NULL DEFAULT 'owner' AFTER email");
    }
    if (!db_has_column('licences', 'key_enc')) {
        db()->exec('ALTER TABLE licences ADD COLUMN key_enc VARCHAR(255) NULL AFTER key_hint');
    }
    q("INSERT INTO settings (name, value) VALUES ('schema_version', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [(string) YUMI_SCHEMA_VERSION]);
    audit('system', 'database_upgraded', null, null, ['from' => $v, 'to' => YUMI_SCHEMA_VERSION]);
}

