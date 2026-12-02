<?php
// Shared web helpers for the setup page and the admin panel: escaping, layout, session, CSRF.
declare(strict_types=1);
defined('YUMI') || exit;

function e($v): string
{
    return htmlspecialchars((string) $v, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
}

function url(string $path): string
{
    return Yumi::$base . $path;
}

/** The computer's system as YUMI reports it ("darwin 21.6.0", "win32 10.0.26100") in words people know. */
function os_label(string $os): string
{
    if (preg_match('/^darwin (\d+)\./', $os, $m)) {
        $darwin = (int) $m[1];
        if ($darwin >= 25) {
            return 'macOS ' . ($darwin + 1);
        }
        return $darwin >= 20 ? 'macOS ' . ($darwin - 9) : 'macOS (Darwin ' . $darwin . ')';
    }
    if (preg_match('/^win32 10\.0\.(\d+)/', $os, $m)) {
        return ((int) $m[1] >= 22000 ? 'Windows 11' : 'Windows 10') . ' (' . $m[1] . ')';
    }
    if (preg_match('/^linux (\S+)/', $os, $m)) {
        return 'Linux ' . $m[1];
    }
    return $os;
}

/** Link to a file in assets/ with a fingerprint of its content, so a new upload is never served from an old
 *  browser or hosting (CDN) copy. */
function asset_url(string $name): string
{
    static $fingerprints = [];
    if (!array_key_exists($name, $fingerprints)) {
        $hash = @md5_file(__DIR__ . '/../assets/' . basename($name));
        $fingerprints[$name] = $hash ? substr($hash, 0, 10) : '';
    }
    return url('/assets/' . $name) . ($fingerprints[$name] !== '' ? '?v=' . $fingerprints[$name] : '');
}

function web_headers(): void
{
    header('Content-Type: text/html; charset=utf-8');
    header('Cache-Control: no-store');
    header("Content-Security-Policy: default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
    header('X-Frame-Options: DENY');
    header('X-Content-Type-Options: nosniff');
    header('Referrer-Policy: no-referrer');
}

function web_session(): void
{
    if (session_status() === PHP_SESSION_ACTIVE) return;
    $secure = request_is_https();
    ini_set('session.use_strict_mode', '1');
    ini_set('session.use_only_cookies', '1');
    ini_set('session.gc_maxlifetime', '43200');
    session_name($secure ? '__Host-yumiadm' : 'yumiadm');
    session_set_cookie_params(['lifetime' => 0, 'path' => '/', 'secure' => $secure, 'httponly' => true, 'samesite' => 'Strict']);
    session_start();
    if (empty($_SESSION['csrf'])) $_SESSION['csrf'] = b64u_enc(random_bytes(32));
}

function csrf_field(): string
{
    return '<input type="hidden" name="csrf" value="' . e($_SESSION['csrf'] ?? '') . '">';
}

function csrf_ok(): bool
{
    $t = $_POST['csrf'] ?? '';
    return is_string($t) && isset($_SESSION['csrf']) && hash_equals($_SESSION['csrf'], $t);
}

function redirect(string $path): void
{
    header('Location: ' . url($path), true, 303);
}

function flash(string $type, string $msg): void
{
    $_SESSION['flash'][] = [$type, $msg];
}

function take_flashes(): string
{
    $out = '';
    foreach ($_SESSION['flash'] ?? [] as [$type, $msg]) $out .= '<div class="flash ' . e($type) . '">' . e($msg) . '</div>';
    unset($_SESSION['flash']);
    return $out;
}

function post_str(string $k, int $max = 300): string
{
    $v = $_POST[$k] ?? '';
    return is_string($v) ? mb_substr(trim($v), 0, $max) : '';
}

function post_int(string $k): ?int
{
    $v = $_POST[$k] ?? '';
    return (is_string($v) && preg_match('/^-?\d{1,9}$/', trim($v))) ? (int) trim($v) : null;
}

function page(string $title, string $body, ?array $nav = null): void
{
    web_headers();
    $navHtml = '';
    if ($nav !== null) {
        // Main admin (owner): everything. Manager: licences. Viewer: looks only.
        $role = $nav['role'] ?? 'owner';
        $items = ['/' => 'Dashboard', '/licences' => 'Licences'];
        if ($role !== 'viewer') $items['/licences/new'] = 'New licence';
        $items['/activity'] = 'Activity';
        if ($role === 'owner') $items += ['/settings' => 'Settings', '/admins' => 'Admins'];
        $items['/account'] = 'Account';
        foreach ($items as $p => $label) {
            $cls = ($nav['active'] ?? '') === $p ? ' class="on"' : '';
            $navHtml .= '<a href="' . e(url($p)) . '"' . $cls . '>' . e($label) . '</a>';
        }
        $navHtml = '<nav class="top"><span class="brand">YUMI AI · Admin</span><div class="links">' . $navHtml . '</div>'
            . '<form method="post" action="' . e(url('/logout')) . '" class="logout">' . csrf_field()
            . '<span class="who">' . e($nav['email'] ?? '') . (isset($nav['role']) ? ' · ' . e(['owner' => 'main admin', 'manager' => 'manager', 'viewer' => 'viewer'][$nav['role']] ?? $nav['role']) : '') . '</span><button class="link">Log out</button></form></nav>';
    }
    echo '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
        . '<meta name="robots" content="noindex,nofollow"><title>' . e($title) . ' · YUMI AI Admin</title>'
        . '<link rel="stylesheet" href="' . e(asset_url('admin.css')) . '"></head><body>'
        . $navHtml . '<main>' . take_flashes() . $body . '</main>'
        . '<script src="' . e(asset_url('qrcode.js')) . '"></script><script src="' . e(asset_url('admin.js')) . '"></script>'
        . '</body></html>';
}

/** Admin display time zone (setting), default UTC. */
function display_tz(): DateTimeZone
{
    static $tz = null;
    if ($tz === null) {
        $name = 'UTC';
        try {
            $name = (string) (q_val("SELECT value FROM settings WHERE name = 'display_timezone'") ?? 'UTC');
        } catch (Throwable $e) {
        }
        try {
            $tz = new DateTimeZone($name);
        } catch (Throwable $e) {
            $tz = new DateTimeZone('UTC');
        }
    }
    return $tz;
}

function fmt_dt(?string $utc, bool $withTime = true): string
{
    $t = ts($utc);
    if ($t === null) return '—';
    $d = (new DateTimeImmutable('@' . $t))->setTimezone(display_tz());
    return $d->format($withTime ? 'Y-m-d H:i' : 'Y-m-d') . ($withTime ? ' ' . $d->format('T') : '');
}

function rel_days(?string $utc): string
{
    $t = ts($utc);
    if ($t === null) return '';
    $days = (int) floor(($t - time()) / 86400);
    if ($t < time()) return 'ended ' . max(0, -$days - 1) . ' d ago';
    return 'in ' . $days . ' d';
}
