<?php
// YUMI AI server (PHP edition): routing, private folder, configuration.
declare(strict_types=1);
defined('YUMI') || exit;

const YUMI_SERVER_VERSION = '1.0.0';

ini_set('display_errors', '0');
error_reporting(E_ALL);
date_default_timezone_set('UTC');

final class Yumi
{
    public static ?array $config = null;
    public static ?string $private = null;
    public static ?PDO $pdo = null;
    public static string $base = '';
}

require __DIR__ . '/crypto.php';
require __DIR__ . '/db.php';
require __DIR__ . '/status.php';

function yumi_app_root(): string
{
    return dirname(__DIR__);
}

/** The hosting account's home folder (parent of "domains" or "public_html"). */
function yumi_home_dir(): string
{
    $root = str_replace('\\', '/', yumi_app_root());
    if (($p = strpos($root, '/domains/')) !== false) return substr($root, 0, $p);
    if (($p = strpos($root, '/public_html')) !== false) return substr($root, 0, $p);
    return dirname($root);
}

/** Where setup creates the private folder: the account home, else the folder that holds public_html. Never inside public_html. */
function yumi_private_target(): ?string
{
    $root = str_replace('\\', '/', yumi_app_root());
    $cands = [yumi_home_dir()];
    if (($p = strpos($root, '/public_html')) !== false) $cands[] = substr($root, 0, $p);
    foreach (array_unique($cands) as $dir) {
        $priv = $dir . '/yumi-private';
        if ((@is_dir($priv) && @is_writable($priv)) || (!@is_dir($priv) && @is_writable($dir))) return $priv;
    }
    return null;
}

/** Finds an existing yumi-private folder (shared by the licence and admin sites), searching upwards. */
function yumi_find_private_dir(): ?string
{
    $dir = yumi_app_root();
    for ($i = 0; $i < 10; $i++) {
        $cand = $dir . '/yumi-private';
        if (@is_file($cand . '/config.php')) return $cand;
        $parent = dirname($dir);
        if ($parent === $dir) break;
        $dir = $parent;
    }
    return null;
}

function yumi_load_config(): void
{
    $p = yumi_find_private_dir();
    if ($p === null) return;
    Yumi::$private = $p;
    @ini_set('error_log', $p . '/logs/php-error.log');
    $c = require $p . '/config.php';
    if (is_array($c)) Yumi::$config = $c;
}

function yumi_installed(): bool
{
    return Yumi::$config !== null && is_file(Yumi::$private . '/keys/k1.secret');
}

function yumi_signing_key(): string
{
    static $sk = null;
    if ($sk === null) {
        $kid = Yumi::$config['signing_kid'] ?? 'k1';
        $raw = base64_decode(trim((string) file_get_contents(Yumi::$private . '/keys/' . $kid . '.secret')), true);
        if ($raw === false || strlen($raw) !== SODIUM_CRYPTO_SIGN_SECRETKEYBYTES) throw new RuntimeException('signing key unreadable');
        $sk = $raw;
    }
    return $sk;
}

function yumi_public_keys(): array
{
    $out = [];
    foreach (['k1', 'k2'] as $kid) {
        $f = Yumi::$private . '/keys/' . $kid . '.public.txt';
        if (is_file($f)) $out[$kid] = trim((string) file_get_contents($f));
    }
    return $out;
}

function request_host(): string
{
    return strtolower(explode(':', (string) ($_SERVER['HTTP_HOST'] ?? ''))[0]);
}

function request_is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '')) === 'https'
        || (int) ($_SERVER['SERVER_PORT'] ?? 0) === 443;
}

function host_is_local(string $h): bool
{
    return in_array($h, ['localhost', '127.0.0.1', '[::1]'], true);
}

function plain_404(): void
{
    http_response_code(404);
    header('Content-Type: text/plain; charset=utf-8');
    header('Cache-Control: no-store');
    echo "Not found\n";
}

function yumi_main(): void
{
    $method = (string) ($_SERVER['REQUEST_METHOD'] ?? 'GET');
    $path = (string) (parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/');
    $script = str_replace('\\', '/', (string) ($_SERVER['SCRIPT_NAME'] ?? '/index.php'));
    $base = str_ends_with($script, '/index.php') ? rtrim(dirname($script), '/') : '';
    if ($base !== '' && str_starts_with($path, $base . '/')) $path = substr($path, strlen($base));
    if ($path === $base) $path = '/';
    if (str_starts_with($path, '/index.php')) $path = substr($path, 10) ?: '/';
    Yumi::$base = $base;

    yumi_load_config();

    if (str_starts_with($path, '/v1/')) {
        require __DIR__ . '/api.php';
        yumi_api($path, $method);
        return;
    }

    if (!yumi_installed() || ($path === '/setup' || str_starts_with($path, '/setup/'))) {
        require __DIR__ . '/setup.php';
        yumi_setup($path, $method);
        return;
    }

    $host = request_host();
    if (in_array($host, Yumi::$config['admin_hosts'] ?? [], true)) {
        if (!request_is_https() && !host_is_local($host)) {
            header('Location: https://' . $host . ($_SERVER['REQUEST_URI'] ?? '/'), true, 301);
            return;
        }
        require __DIR__ . '/admin.php';
        yumi_admin($path, $method);
        return;
    }

    if ($path === '/') {
        header('Content-Type: text/plain; charset=utf-8');
        header('Cache-Control: no-store');
        echo "YUMI AI licence service\n";
        return;
    }
    plain_404();
}
