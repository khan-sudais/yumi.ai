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
