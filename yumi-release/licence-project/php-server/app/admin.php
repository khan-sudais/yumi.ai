<?php
// Admin panel: login (password), licences, devices, reasons, settings, activity, admins.
// Roles: owner (main admin: everything), manager (licences), viewer (looks only). Risky actions (Settings, Admins,
// deleting logs) need the main admin's authenticator code, which unlocks them for 15 minutes.
declare(strict_types=1);
defined('YUMI') || exit;

require_once __DIR__ . '/web.php';

const ADMIN_IDLE = 1800;      // 30 min without activity -> log in again
const ADMIN_MAX = 43200;      // 12 h maximum session
const ADMIN_UNLOCK = 900;     // risky actions stay unlocked 15 min after the authenticator code
const ADMIN_ROLES = ['owner' => 'Main admin (everything)', 'manager' => 'Manager (licences)', 'viewer' => 'Viewer (looks only)'];

// ---------------------------------------------------------------- shared bits

function totp_setup_html(array $admin, string $action): string
{
    $issuer = 'YUMI AI Admin';
    $uri = 'otpauth://totp/' . rawurlencode($issuer . ':' . $admin['email']) . '?secret=' . $admin['totp_secret'] . '&issuer=' . rawurlencode($issuer) . '&digits=6&period=30';
    return '<h1>Turn on 2-step verification</h1><div class="card narrow">'
        . '<ol class="steps"><li>Install <b>Google Authenticator</b> or <b>Microsoft Authenticator</b> on your phone.</li>'
        . '<li>Scan this code (or type the key below).</li><li>Enter the 6-digit code from the app.</li></ol>'
        . '<div id="qr" class="qr" data-uri="' . e($uri) . '"></div>'
        . '<p class="muted">Key: <code class="copy">' . e(trim(chunk_split($admin['totp_secret'], 4, ' '))) . '</code></p>'
        . '<form method="post" action="' . e($action) . '">' . csrf_field()
        . '<label>6-digit code<input name="code" inputmode="numeric" pattern="\d{6}" maxlength="6" required autocomplete="one-time-code" autofocus></label>'
        . '<button class="primary">Confirm</button></form></div>';
}

function current_admin(): ?array
{
    $id = (int) ($_SESSION['admin_id'] ?? 0);
    if ($id <= 0) return null;
    $now = time();
    if ($now - (int) ($_SESSION['seen_at'] ?? 0) > ADMIN_IDLE || $now - (int) ($_SESSION['login_at'] ?? 0) > ADMIN_MAX) {
        unset($_SESSION['admin_id']);
        flash('info', 'Please log in again.');
        return null;
    }
    $a = q_one('SELECT * FROM admin_users WHERE id = ?', [$id]);
    if (!$a) return null;
    $_SESSION['seen_at'] = $now;
    return $a;
}

function admin_role(array $me): string
{
    $r = (string) ($me['role'] ?? 'owner');
    return isset(ADMIN_ROLES[$r]) ? $r : 'viewer';
}

function is_owner(array $me): bool
{
    return admin_role($me) === 'owner';
}

function can_manage(array $me): bool
{
    return admin_role($me) !== 'viewer';
}

function nav_for(array $me, string $active): array
{
    return ['active' => $active, 'email' => $me['email'], 'role' => admin_role($me)];
}

function deny(array $me): void
{
    http_response_code(403);
    page('Not allowed', '<h1>Not allowed</h1><p>Your admin role (' . e(ADMIN_ROLES[admin_role($me)]) . ') cannot do this. Ask the main admin.</p>', nav_for($me, ''));
}

/** Seconds left of the 15-minute unlock for risky actions (0 = locked). */
function unlocked_for(): int
{
    return max(0, (int) ($_SESSION['unlock_until'] ?? 0) - time());
}

/** The "unlock risky actions" card shown on Settings, Admins and Activity (main admin only). */
function unlock_card(array $me, string $back): string
{
    $left = unlocked_for();
    if ($left > 0) return '<p class="small muted">Risky actions unlocked for ' . (int) ceil($left / 60) . ' more min.</p>';
    if (!(int) $me['totp_confirmed']) {
        return '<div class="card narrow"><h2>Risky actions are locked</h2><p>Set up your authenticator app on the <a href="' . e(url('/account')) . '">Account</a> page first. '
            . 'Its 6-digit code unlocks Settings, Admins and deleting logs.</p></div>';
    }
    return '<form method="post" action="' . e(url('/unlock')) . '" class="card narrow">' . csrf_field() . '<input type="hidden" name="back" value="' . e($back) . '">'
        . '<h2>Risky actions are locked</h2><p class="small">Enter the 6-digit code from your authenticator app. It unlocks Settings, Admins and deleting logs for 15 minutes.</p>'
        . '<label>6-digit code<input name="code" inputmode="numeric" pattern="\d{6}" maxlength="6" required autocomplete="one-time-code"></label>'
        . '<button class="primary">Unlock</button></form>';
}

/** True when risky actions are unlocked; otherwise says so and sends the admin back. */
function require_unlocked(string $back): bool
{
    if (unlocked_for() > 0) return true;
    flash('error', 'This is a risky action: unlock it first with the 6-digit code from your authenticator app.');
    redirect($back);
    return false;
}

function admin_unlock(array $me, string $method): void
{
    $back = (string) ($_POST['back'] ?? '/');
    if (!in_array($back, ['/settings', '/admins', '/activity'], true)) $back = '/';
    if ($method !== 'POST' || !is_owner($me)) {
        deny($me);
        return;
    }
    if (!csrf_ok()) {
        flash('error', 'The form expired. Please try again.');
    } elseif (!(int) $me['totp_confirmed']) {
        flash('error', 'Set up your authenticator app on the Account page first.');
    } else {
        $step = totp_match($me['totp_secret'], post_str('code', 10));
        if ($step !== null && $step > (int) $me['totp_last_step']) {
            q('UPDATE admin_users SET totp_last_step = ? WHERE id = ?', [$step, $me['id']]);
            $_SESSION['unlock_until'] = time() + ADMIN_UNLOCK;
            audit('admin:' . $me['email'], 'admin_unlocked');
            flash('ok', 'Risky actions unlocked for 15 minutes.');
        } else {
            flash('error', 'That code did not match. Try the newest code.');
        }
    }
    redirect($back);
}

function licence_by_pid(string $pid): ?array
{
    return is_public_id($pid, 'lic') ? q_one('SELECT * FROM licences WHERE public_id = ?', [$pid]) : null;
}

function status_badge(array $l): string
{
    $paid = ts($l['paid_until']);
    $st = $l['status'];
    if ($st === 'active' && $paid !== null && $paid <= time()) $st = 'expired';
    return '<span class="badge ' . e($st) . '">' . e($st) . '</span>';
}

function licence_snapshot(array $l): array
{
    return [
        'status' => $l['status'], 'reason_code' => $l['reason_code'], 'message' => $l['message'],
        'devices_allowed' => (int) $l['devices_allowed'], 'paid_until' => $l['paid_until'],
        'offline_grace_hours' => (int) $l['offline_grace_hours'], 'check_every_minutes' => (int) $l['check_every_minutes'],
        'plan' => $l['plan_name'], 'features' => $l['features'],
    ];
}

function reason_options(array $reasons, ?string $selected): string
{
    $o = '';
    foreach ($reasons as $code => $r) {
        $o .= '<option value="' . e($code) . '"' . ($code === $selected ? ' selected' : '') . '>' . e($r['title']) . '</option>';
    }
    return $o;
}

function features_inputs(?string $json): string
{
    $f = resolve_features($json);
    $names = ['chat' => 'AI chat', 'channels' => 'Messaging channels (WhatsApp, Telegram …)', 'automations' => 'Scheduled automations', 'skills' => 'Install skills / plugins'];
    $o = '';
    foreach ($names as $k => $label) {
        $o .= '<label class="check"><input type="checkbox" name="feat_' . $k . '" value="1"' . ($f[$k] ? ' checked' : '') . '> ' . e($label) . '</label>';
    }
    return $o;
}

function features_from_post(): ?string
{
    $off = [];
    foreach (YUMI_FEATURES as $f) if (empty($_POST['feat_' . $f])) $off[$f] = false;
    return $off ? json_encode($off, YUMI_JSON) : null;
}

/** "YYYY-MM-DD" in the display time zone -> end of that day as UTC DATETIME. */
function date_end_of_day(string $ymd): ?string
{
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $ymd)) return null;
    try {
        $d = new DateTimeImmutable($ymd . ' 23:59:59', display_tz());
    } catch (Throwable $e) {
        return null;
    }
    return dt($d->getTimestamp());
}

// ---------------------------------------------------------------- login / logout / 2fa

function admin_login(string $method): void
{
    if ($method === 'POST') {
        $email = strtolower(post_str('email', 255));
        $pass = (string) ($_POST['password'] ?? '');
        $ip = substr((string) ($_SERVER['REMOTE_ADDR'] ?? ''), 0, 45);
        $fail = 'Email or password is wrong.';
        if (!csrf_ok()) {
            flash('error', 'The form expired. Please try again.');
        } elseif (!rate_hit("login:$ip", 20, 900)) {
            flash('error', 'Too many login attempts from your network. Wait 15 minutes.');
        } else {
            $a = q_one('SELECT * FROM admin_users WHERE email = ?', [$email]);
            $locked = $a && ts($a['locked_until']) !== null && ts($a['locked_until']) > time();
            if ($locked) {
                flash('error', 'This account is locked for 15 minutes after too many wrong attempts.');
            } elseif ($a && password_verify($pass, $a['password_hash'])) {
                if (password_needs_rehash($a['password_hash'], PASSWORD_DEFAULT)) {
                    q('UPDATE admin_users SET password_hash = ? WHERE id = ?', [password_hash($pass, PASSWORD_DEFAULT), $a['id']]);
                }
                q('UPDATE admin_users SET failed_count = 0, locked_until = NULL, last_login_at = ? WHERE id = ?', [dt(time()), $a['id']]);
                session_regenerate_id(true);
                $_SESSION['admin_id'] = (int) $a['id'];
                $_SESSION['login_at'] = $_SESSION['seen_at'] = time();
                $_SESSION['unlock_until'] = 0;
                audit('admin:' . $a['email'], 'admin_login', null, null, ['ip' => $ip]);
                redirect('/');
                return;
            } else {
                if ($a) admin_count_failure($a, $ip);
                flash('error', $fail);
            }
        }
    }
    $body = '<div class="card narrow login"><h1>YUMI AI Admin</h1>'
        . '<form method="post" action="' . e(url('/login')) . '">' . csrf_field()
        . '<label>Email<input name="email" type="email" required autocomplete="username" autofocus></label>'
        . '<label>Password<input name="password" type="password" required autocomplete="current-password"></label>'
        . '<button class="primary">Log in</button></form>'
        . '<p class="small muted">Risky actions (Settings, Admins, deleting logs) ask for the 6-digit code from the main admin\'s authenticator app.</p></div>';
    page('Log in', $body);
}

function admin_count_failure(array $a, string $ip): void
{
    $n = (int) $a['failed_count'] + 1;
    if ($n >= 5) {
        q('UPDATE admin_users SET failed_count = 0, locked_until = ? WHERE id = ?', [dt(time() + 900), $a['id']]);
        audit('system', 'admin_locked', null, null, ['email' => $a['email'], 'ip' => $ip]);
    } else {
        q('UPDATE admin_users SET failed_count = ? WHERE id = ?', [$n, $a['id']]);
    }
}

function admin_2fa_setup(string $method): void
{
    $id = (int) ($_SESSION['pending_2fa'] ?? 0);
    $a = $id ? q_one('SELECT * FROM admin_users WHERE id = ?', [$id]) : null;
    if (!$a) {
        redirect('/login');
        return;
    }
    if ($method === 'POST') {
        $step = csrf_ok() ? totp_match($a['totp_secret'], post_str('code', 10)) : null;
        if ($step !== null) {
            q('UPDATE admin_users SET totp_confirmed = 1, totp_last_step = ?, last_login_at = ? WHERE id = ?', [$step, dt(time()), $id]);
            audit('admin:' . $a['email'], 'admin_2fa_confirmed');
            session_regenerate_id(true);
            unset($_SESSION['pending_2fa']);
            $_SESSION['admin_id'] = $id;
            $_SESSION['login_at'] = $_SESSION['seen_at'] = time();
            redirect('/');
            return;
        }
        flash('error', 'That code did not match. Try the newest code.');
    }
    page('2-step verification', totp_setup_html($a, url('/2fa-setup')));
}

// ---------------------------------------------------------------- pages

function admin_dashboard(array $me): void
{
    $now = dt(time());
    $soon = dt(time() + 7 * 86400);
    $s = q_one("SELECT
        COUNT(*) AS total,
        SUM(status = 'active' AND (paid_until IS NULL OR paid_until > ?)) AS active,
        SUM(status = 'suspended') AS suspended,
        SUM(status = 'blocked') AS blocked,
        SUM(status = 'active' AND paid_until IS NOT NULL AND paid_until <= ?) AS expired,
        SUM(status = 'active' AND paid_until > ? AND paid_until <= ?) AS expiring
      FROM licences", [$now, $now, $now, $soon]);
    $dev = q_one("SELECT SUM(status = 'active') AS active, SUM(status = 'active' AND last_seen > ?) AS seen24, SUM(copy_flags > 0 AND status = 'active') AS flagged FROM devices", [dt(time() - 86400)]);
    $tile = fn ($label, $v, $link = null) => '<a class="tile" href="' . e(url($link ?? '/licences')) . '"><b>' . (int) $v . '</b><span>' . e($label) . '</span></a>';
    $body = '<h1>Dashboard</h1><div class="tiles">'
        . $tile('Licences', $s['total'] ?? 0)
        . $tile('Active', $s['active'] ?? 0, '/licences?status=active')
        . $tile('Ending in 7 days', $s['expiring'] ?? 0, '/licences?status=expiring')
        . $tile('Expired', $s['expired'] ?? 0, '/licences?status=expired')
        . $tile('Suspended', $s['suspended'] ?? 0, '/licences?status=suspended')
        . $tile('Blocked', $s['blocked'] ?? 0, '/licences?status=blocked')
        . $tile('Active computers', $dev['active'] ?? 0)
        . $tile('Checked in last 24 h', $dev['seen24'] ?? 0)
        . $tile('Copy warnings', $dev['flagged'] ?? 0, '/activity')
        . '</div>' . (can_manage($me) ? '<p><a class="button primary" href="' . e(url('/licences/new')) . '">+ New licence</a></p>' : '')
        . '<h2>Recent activity</h2>' . activity_table(q_all(activity_sql('') . ' ORDER BY a.id DESC LIMIT 15'));
    page('Dashboard', $body, nav_for($me, '/'));
}

function activity_sql(string $where): string
{
    return 'SELECT a.*, l.public_id AS lic_pid, c.email AS cust_email, d.public_id AS dev_pid, d.name AS dev_name
              FROM audit_log a LEFT JOIN licences l ON l.id = a.licence_id LEFT JOIN customers c ON c.id = l.customer_id
              LEFT JOIN devices d ON d.id = a.device_id ' . $where;
}

function activity_table(array $rows): string
{
    if (!$rows) return '<p class="muted">Nothing yet.</p>';
    $o = '<table class="list"><tr><th>When</th><th>Who</th><th>What</th><th>Licence</th><th>Details</th></tr>';
    foreach ($rows as $r) {
        $lic = $r['lic_pid'] ? '<a href="' . e(url('/licence?id=' . $r['lic_pid'])) . '">' . e($r['cust_email'] ?? $r['lic_pid']) . '</a>' : '';
        $detail = $r['detail'] ? mb_substr((string) $r['detail'], 0, 220) : '';
        if ($r['dev_name'] || $r['dev_pid']) $detail = 'computer ' . ($r['dev_name'] ?: $r['dev_pid']) . ($detail ? ' · ' . $detail : '');
        $o .= '<tr><td class="nowrap">' . e(fmt_dt($r['at'])) . '</td><td>' . e($r['actor']) . '</td><td>' . e(str_replace('_', ' ', $r['action'])) . '</td><td>' . $lic . '</td><td class="small">' . e($detail) . '</td></tr>';
    }
    return $o . '</table>';
}

function admin_licences(array $me): void
{
    $qs = trim((string) ($_GET['q'] ?? ''));
    $status = (string) ($_GET['status'] ?? '');
    $where = [];
    $args = [];
    if ($qs !== '') {
        $core = normalize_licence_key($qs);
        if ($core !== null) {
            $where[] = 'l.key_hash = ?';
            $args[] = licence_key_hash($core);
        } elseif (is_public_id($qs, 'lic')) {
            $where[] = 'l.public_id = ?';
            $args[] = $qs;
        } else {
            $where[] = '(c.email LIKE ? OR c.name LIKE ? OR l.note LIKE ?)';
            $like = '%' . addcslashes($qs, '%_\\') . '%';
            array_push($args, $like, $like, $like);
        }
    }
    $now = dt(time());
    switch ($status) {
        case 'active':
            $where[] = "l.status = 'active' AND (l.paid_until IS NULL OR l.paid_until > ?)";
            $args[] = $now;
            break;
        case 'suspended':
        case 'blocked':
            $where[] = 'l.status = ?';
            $args[] = $status;
            break;
        case 'expired':
            $where[] = "l.status = 'active' AND l.paid_until IS NOT NULL AND l.paid_until <= ?";
            $args[] = $now;
            break;
        case 'expiring':
            $where[] = "l.status = 'active' AND l.paid_until > ? AND l.paid_until <= ?";
            array_push($args, $now, dt(time() + 7 * 86400));
            break;
    }
    $rows = q_all('SELECT l.*, c.email, c.name AS cust_name,
                     (SELECT COUNT(*) FROM devices d WHERE d.licence_id = l.id AND d.status = \'active\') AS dev_active,
                     (SELECT MAX(d.last_seen) FROM devices d WHERE d.licence_id = l.id) AS last_seen
                   FROM licences l JOIN customers c ON c.id = l.customer_id '
        . ($where ? 'WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY l.id DESC LIMIT 300', $args);
    $opts = '';
    foreach (['' => 'All', 'active' => 'Active', 'expiring' => 'Ending in 7 days', 'expired' => 'Expired', 'suspended' => 'Suspended', 'blocked' => 'Blocked'] as $k => $label) {
        $opts .= '<option value="' . e($k) . '"' . ($k === $status ? ' selected' : '') . '>' . e($label) . '</option>';
    }
    $t = '<table class="list"><tr><th>Customer</th><th>Status</th><th>Plan</th><th>Computers</th><th>Paid until</th><th>Last check-in</th></tr>';
    foreach ($rows as $r) {
        $t .= '<tr><td><a href="' . e(url('/licence?id=' . $r['public_id'])) . '">' . e($r['email']) . '</a>'
            . ($r['cust_name'] ? '<div class="small muted">' . e($r['cust_name']) . '</div>' : '') . '</td>'
            . '<td>' . status_badge($r) . ($r['reason_code'] ? '<div class="small muted">' . e($r['reason_code']) . '</div>' : '') . '</td>'
            . '<td>' . e($r['plan_name']) . '</td><td>' . (int) $r['dev_active'] . ' / ' . (int) $r['devices_allowed'] . '</td>'
            . '<td class="nowrap">' . e(fmt_dt($r['paid_until'], false)) . '<div class="small muted">' . e(rel_days($r['paid_until'])) . '</div></td>'
            . '<td class="nowrap">' . e(fmt_dt($r['last_seen'])) . '</td></tr>';
    }
    $t .= '</table>';
    $body = '<h1>Licences</h1><form method="get" action="' . e(url('/licences')) . '" class="filters">'
        . '<input name="q" value="' . e($qs) . '" placeholder="Email, name, licence key or lic_… id">'
        . '<select name="status">' . $opts . '</select><button>Search</button>'
        . (can_manage($me) ? '<a class="button primary" href="' . e(url('/licences/new')) . '">+ New licence</a>' : '') . '</form>'
        . ($rows ? $t : '<p class="muted">No licences found.</p>');
    page('Licences', $body, nav_for($me, '/licences'));
}

function admin_new_licence(array $me, string $method): void
{
    if (!can_manage($me)) {
        deny($me);
        return;
    }
    if ($method === 'POST') {
        $email = strtolower(post_str('email', 255));
        $name = post_str('name', 255);
        $plan = post_str('plan', 60) ?: 'Standard';
        $devices = post_int('devices');
        $grace = post_int('grace');
        $check = post_int('check');
        $period = post_str('period', 10);
        $errors = [];
        if (!csrf_ok()) $errors[] = 'The form expired. Please try again.';
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) $errors[] = 'Customer email is not valid.';
        if ($devices === null || $devices < 0 || $devices > 1000) $errors[] = 'Computers allowed: 0–1000.';
        if ($grace === null || $grace < 1 || $grace > 8760) $errors[] = 'Offline hours: 1–8760.';
        if ($check === null || $check < 5 || $check > 1440) $errors[] = 'Check-in minutes: 5–1440.';
        $paid = null;
        if ($period === 'days') {
            $days = post_int('days');
            if ($days === null || $days < 1 || $days > 36500) $errors[] = 'Days: 1–36500.';
            else $paid = dt(time() + $days * 86400);
        } elseif ($period === 'until') {
            $paid = date_end_of_day(post_str('until', 10));
            if ($paid === null) $errors[] = 'Choose an end date.';
        } elseif ($period !== 'none') {
            $errors[] = 'Choose how long the licence runs.';
        }
        if (!$errors) {
            $key = generate_licence_key();
            $core = normalize_licence_key($key);
            $pid = new_public_id('lic');
            $now = dt(time());
            $pdo = db();
            $pdo->beginTransaction();
            q('INSERT INTO customers (email, name, created_at) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE name = COALESCE(VALUES(name), name)', [$email, $name ?: null, $now]);
            $custId = (int) q_val('SELECT id FROM customers WHERE email = ?', [$email]);
            q('INSERT INTO licences (public_id, customer_id, key_hash, key_hint, key_enc, plan_name, devices_allowed, paid_until, offline_grace_hours, check_every_minutes, features, note, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                [$pid, $custId, licence_key_hash($core), licence_key_hint($core), licence_key_seal($key), $plan, $devices, $paid, $grace, $check, features_from_post(), post_str('note', 1000) ?: null, $now, $now]);
            $licId = (int) $pdo->lastInsertId();
            audit('admin:' . $me['email'], 'licence_created', $licId, null, ['plan' => $plan, 'devices_allowed' => $devices, 'paid_until' => $paid]);
            $pdo->commit();
            $_SESSION['new_key'] = [$pid, $key];
            redirect('/licence?id=' . $pid);
            return;
        }
        foreach ($errors as $m) flash('error', $m);
    }
    $body = '<h1>New licence</h1><form method="post" action="' . e(url('/licences/new')) . '" class="card">' . csrf_field()
        . '<div class="grid2"><label>Customer email<input name="email" type="email" required maxlength="255" value="' . e($_POST['email'] ?? '') . '"></label>'
        . '<label>Customer name (optional)<input name="name" maxlength="255" value="' . e($_POST['name'] ?? '') . '"></label>'
        . '<label>Plan name<input name="plan" maxlength="60" value="' . e($_POST['plan'] ?? 'Standard') . '"></label>'
        . '<label>Computers allowed<input name="devices" type="number" min="0" max="1000" value="' . e($_POST['devices'] ?? '1') . '"></label></div>'
        . '<fieldset><legend>How long</legend>'
        . '<label class="check"><input type="radio" name="period" value="days" checked> Days from today <input name="days" type="number" min="1" max="36500" value="30" class="short"></label>'
        . '<label class="check"><input type="radio" name="period" value="until"> Until date <input name="until" type="date"></label>'
        . '<label class="check"><input type="radio" name="period" value="none"> No end date</label></fieldset>'
        . '<fieldset><legend>Plan switches</legend>' . features_inputs(null) . '</fieldset>'
        . '<div class="grid2"><label>Works offline for (hours) — used when there is no end date<input name="grace" type="number" min="1" max="8760" value="72"></label>'
        . '<label>Checks in every (minutes)<input name="check" type="number" min="5" max="1440" value="60"></label></div>'
        . '<label>Private note (only you see it)<textarea name="note" maxlength="1000"></textarea></label>'
        . '<button class="primary">Create licence</button></form>';
    page('New licence', $body, nav_for($me, '/licences/new'));
}

/** The paid-until change asked for by an "extend" or "until" form: [ok, new value (null = no end date), text or problem]. */
function paid_until_request(array $l): array
{
    if (post_str('do', 30) === 'extend') {
        $days = post_int('days');
        if ($days === null || $days < 1 || $days > 36500) return [false, null, 'Days: 1–36500.'];
        $base = max(time(), ts($l['paid_until']) ?? time());
        return [true, dt($base + $days * 86400), 'Add ' . $days . ' days'];
    }
    $u = post_str('until', 10);
    if ($u === 'none') return [true, null, 'Remove the end date'];
    $paid = date_end_of_day($u);
    return $paid === null ? [false, null, 'Choose a date.'] : [true, $paid, 'Set the paid-until date'];
}

/** Shown before any paid-until change is saved: before → after, Confirm or Cancel. */
function admin_confirm_paid_until(array $me, array $l): void
{
    [$ok, $new, $text] = paid_until_request($l);
    if (!$ok) {
        flash('error', $text);
        redirect('/licence?id=' . $l['public_id']);
        return;
    }
    $cust = q_one('SELECT * FROM customers WHERE id = ?', [$l['customer_id']]);
    $do = post_str('do', 30);
    $hidden = '<input type="hidden" name="id" value="' . e($l['public_id']) . '"><input type="hidden" name="do" value="' . e($do) . '"><input type="hidden" name="confirm" value="1">'
        . ($do === 'extend' ? '<input type="hidden" name="days" value="' . (int) post_int('days') . '">' : '<input type="hidden" name="until" value="' . e(post_str('until', 10)) . '">');
    $after = $new === null ? 'No end date' : fmt_dt($new) . ' (' . rel_days($new) . ')';
    $body = '<h1>Confirm the change</h1><div class="card narrow"><p><b>' . e($cust['email'] ?? '') . '</b> · plan ' . e($l['plan_name']) . '</p>'
        . '<p>' . e($text) . '.</p>'
        . '<table class="list"><tr><th>Paid until now</th><td>' . e($l['paid_until'] === null ? 'No end date' : fmt_dt($l['paid_until'])) . '</td></tr>'
        . '<tr><th>After the change</th><td><b>' . e($after) . '</b></td></tr></table>'
        . '<form method="post" action="' . e(url('/licence')) . '" class="row">' . csrf_field() . $hidden
        . '<button class="primary">Confirm change</button> <a class="button" href="' . e(url('/licence?id=' . $l['public_id'])) . '">Cancel</a></form>'
        . '<p class="small muted">Nothing changes until you press Confirm change.</p></div>';
    page('Confirm change', $body, nav_for($me, '/licences'));
}

function admin_licence(array $me, string $method): void
{
    $pid = (string) ($_GET['id'] ?? $_POST['id'] ?? '');
    $l = licence_by_pid($pid);
    if (!$l) {
        http_response_code(404);
        page('Not found', '<h1>Licence not found</h1>', nav_for($me, '/licences'));
        return;
    }
    if ($method === 'POST') {
        if (!can_manage($me)) {
            deny($me);
            return;
        }
        if (in_array(post_str('do', 30), ['extend', 'until'], true) && post_str('confirm', 1) !== '1' && csrf_ok()) {
            admin_confirm_paid_until($me, $l);
            return;
        }
        admin_licence_action($me, $l);
        redirect('/licence?id=' . $pid);
        return;
    }
    $manage = can_manage($me);
    $cust = q_one('SELECT * FROM customers WHERE id = ?', [$l['customer_id']]);
    $reasons = load_reasons();
    $devices = q_all('SELECT * FROM devices WHERE licence_id = ? ORDER BY (status = \'active\') DESC, first_seen, id', [$l['id']]);
    $active = count(array_filter($devices, fn ($d) => $d['status'] === 'active'));
    $steps = fn (string $key) => '<p class="small muted">Customer steps: install YUMI AI, then run <code>yumi activate ' . e($key) . '</code> or paste the key on the dashboard activation page.</p>';
    $keyBox = '';
    if (!empty($_SESSION['new_key']) && $_SESSION['new_key'][0] === $pid) {
        $keyBox = '<div class="card keybox"><h2>New licence key</h2><p>Copy it and send it to the customer. '
            . ($l['key_enc'] !== null ? 'You can show it again later on this page (Show key).' : 'It could not be stored for showing again, so copy it now.') . '</p>'
            . '<p><code class="copy big">' . e($_SESSION['new_key'][1]) . '</code></p>' . $steps($_SESSION['new_key'][1]) . '</div>';
        unset($_SESSION['new_key']);
    } elseif (!empty($_SESSION['show_key']) && $_SESSION['show_key'][0] === $pid) {
        $keyBox = '<div class="card keybox"><h2>Licence key</h2><p><code class="copy big">' . e($_SESSION['show_key'][1]) . '</code></p>' . $steps($_SESSION['show_key'][1]) . '</div>';
        unset($_SESSION['show_key']);
    }
    // Viewers see the same page without any buttons or inputs.
    $form = $manage
        ? fn (string $do, string $inner, string $cls = '') => '<form method="post" action="' . e(url('/licence')) . '" class="' . $cls . '">' . csrf_field()
            . '<input type="hidden" name="id" value="' . e($pid) . '"><input type="hidden" name="do" value="' . e($do) . '">' . $inner . '</form>'
        : fn (string $do, string $inner, string $cls = '') => '';

    $statusCard = '<div class="card"><h2>On / off</h2><p>Now: ' . status_badge($l)
        . ($l['reason_code'] ? ' — ' . e($reasons[$l['reason_code']]['title'] ?? $l['reason_code']) : '') . '</p>'
        . ($l['message'] ? '<p class="small">Message to customer: “' . e($l['message']) . '”</p>' : '')
        . $form('status', '<div class="grid3"><label>Set to<select name="status"><option value="active">On (active)</option><option value="suspended">Suspended (temporary)</option><option value="blocked">Blocked</option></select></label>'
            . '<label>Reason (shown to customer)<select name="reason">' . reason_options($reasons, $l['reason_code'] ?: 'payment_overdue') . '</select></label>'
            . '<label>Own message (optional)<input name="message" maxlength="300" placeholder="Leave empty to use the reason text"></label></div>'
            . '<button class="primary">Apply</button><p class="small muted">YUMI stops or starts at its next check-in (active: every ' . (int) $l['check_every_minutes'] . ' min, stopped: every few minutes).</p>')
        . '</div>';

    $paidCard = '<div class="card"><h2>Paid until</h2><p><b>' . e($l['paid_until'] === null ? 'No end date' : fmt_dt($l['paid_until'])) . '</b> <span class="muted">' . e(rel_days($l['paid_until'])) . '</span></p>'
        . ($manage
            ? '<div class="row">' . $form('extend', '<input type="hidden" name="days" value="30"><button>+ 30 days</button>', 'inline')
              . $form('extend', '<input type="hidden" name="days" value="365"><button>+ 1 year</button>', 'inline')
              . $form('extend', '<input name="days" type="number" min="1" max="36500" class="short" required placeholder="days"><button>+ days</button>', 'inline') . '</div>'
              . '<div class="row">' . $form('until', '<input name="until" type="date" required><button>Set date</button>', 'inline')
              . $form('until', '<input type="hidden" name="until" value="none"><button>No end date</button>', 'inline') . '</div>'
              . '<p class="small muted">You confirm every change on the next screen. YUMI stops by itself at this time, even without internet.</p>'
            : '')
        . '</div>';

    $limitsCard = '<div class="card"><h2>Limits</h2>' . ($manage
        ? $form('limits',
            '<div class="grid2"><label>Plan name<input name="plan" maxlength="60" value="' . e($l['plan_name']) . '"></label>'
            . '<label>Computers allowed (' . $active . ' in use)<input name="devices" type="number" min="0" max="1000" value="' . (int) $l['devices_allowed'] . '"></label>'
            . '<label>Works offline for (hours) — used when there is no end date<input name="grace" type="number" min="1" max="8760" value="' . (int) $l['offline_grace_hours'] . '"></label>'
            . '<label>Checks in every (minutes)<input name="check" type="number" min="5" max="1440" value="' . (int) $l['check_every_minutes'] . '"></label></div>'
            . '<button>Save limits</button>')
        : '<p>Plan ' . e($l['plan_name']) . ' · computers allowed ' . (int) $l['devices_allowed'] . ' (' . $active . ' in use) · offline ' . (int) $l['offline_grace_hours'] . ' h · checks in every ' . (int) $l['check_every_minutes'] . ' min</p>')
        . '</div>';

    $on = array_keys(array_filter(resolve_features($l['features'])));
    $featCard = '<div class="card"><h2>Plan switches</h2>' . ($manage
        ? $form('features', features_inputs($l['features']) . '<button>Save switches</button>')
        : '<p>' . e($on ? implode(', ', $on) : 'all off') . '</p>') . '</div>';

    $dt = '<table class="list"><tr><th>Computer</th><th>Status</th><th>YUMI</th><th>First / last check-in</th><th>IP</th><th></th></tr>';
    foreach ($devices as $d) {
        $act = $d['status'] === 'active'
            ? $form('device_remove', '<input type="hidden" name="device" value="' . e($d['public_id']) . '"><select name="reason">' . reason_options($reasons, 'device_removed') . '</select><button class="danger">Remove</button>', 'inline')
            : $form('device_restore', '<input type="hidden" name="device" value="' . e($d['public_id']) . '"><button>Restore</button>', 'inline');
        $dt .= '<tr><td>' . e($d['name'] ?: '?') . '<div class="small muted">' . e(os_label((string) ($d['os'] ?? ''))) . ' · ' . e($d['public_id']) . '</div></td>'
            . '<td><span class="badge ' . e($d['status']) . '">' . e($d['status']) . '</span>' . ($d['reason_code'] ? '<div class="small muted">' . e($d['reason_code']) . '</div>' : '')
            . ((int) $d['copy_flags'] > 0 ? '<div class="small warn">copy warnings: ' . (int) $d['copy_flags'] . '</div>' : '') . '</td>'
            . '<td>' . e($d['app_version'] ?? '') . '</td><td class="nowrap small">' . e(fmt_dt($d['first_seen'])) . '<br>' . e(fmt_dt($d['last_seen'])) . '</td>'
            . '<td class="small">' . e($d['last_ip'] ?? '') . '</td><td>' . $act . '</td></tr>';
    }
    $dt .= '</table>';
    $devCard = '<div class="card"><h2>Computers</h2>' . ($devices ? $dt : '<p class="muted">Not activated yet.</p>') . '</div>';

    $noteCard = '<div class="card"><h2>Private note</h2>'
        . ($manage
            ? $form('note', '<textarea name="note" maxlength="1000">' . e($l['note'] ?? '') . '</textarea><button>Save note</button>')
            : '<p>' . e($l['note'] ?? '—') . '</p>')
        . '<h2>Licence key</h2><p>Key: <code>' . e($l['key_hint']) . '</code></p>'
        . ($manage
            ? ($l['key_enc'] !== null
                ? $form('show_key', '<button>Show key</button>', 'inline')
                : '<p class="small muted">This key was made before keys could be shown again, so only its fingerprint is stored. “Make a new key” gives a key you can show later (computers already active keep working).</p>')
              . $form('reset_key', '<label class="check"><input type="checkbox" name="confirm" value="1" required> I understand the old key stops working for new activations (computers already active keep working).</label><button class="danger">Make a new key</button>')
            : '')
        . '</div>';

    $hist = activity_table(q_all(activity_sql('WHERE a.licence_id = ?') . ' ORDER BY a.id DESC LIMIT 50', [$l['id']]));
    $body = '<p><a href="' . e(url('/licences')) . '">← Licences</a></p>'
        . '<h1>' . e($cust['email']) . ' ' . status_badge($l) . '</h1>'
        . '<p class="muted">' . e($cust['name'] ?? '') . ' · ' . e($l['public_id']) . ' · plan ' . e($l['plan_name']) . ' · created ' . e(fmt_dt($l['created_at'])) . '</p>'
        . $keyBox . '<div class="cols">' . $statusCard . $paidCard . $limitsCard . $featCard . '</div>' . $devCard . $noteCard
        . '<h2>History</h2>' . $hist;
    page($cust['email'], $body, nav_for($me, '/licences'));
}

function admin_licence_action(array $me, array $l): void
{
    if (!can_manage($me)) return;
    if (!csrf_ok()) {
        flash('error', 'The form expired. Please try again.');
        return;
    }
    $actor = 'admin:' . $me['email'];
    $before = licence_snapshot($l);
    $id = (int) $l['id'];
    $now = dt(time());
    $reasons = load_reasons();
    switch (post_str('do', 30)) {
        case 'status':
            $st = post_str('status', 20);
            if (!in_array($st, ['active', 'suspended', 'blocked'], true)) return;
            if ($st === 'active') {
                q("UPDATE licences SET status = 'active', reason_code = NULL, message = NULL, updated_at = ? WHERE id = ?", [$now, $id]);
                flash('ok', 'Turned on. YUMI starts again at its next check-in.');
            } else {
                $reason = post_str('reason', 40);
                if (!isset($reasons[$reason])) {
                    flash('error', 'Choose a reason.');
                    return;
                }
                $msg = post_str('message', 300);
                q('UPDATE licences SET status = ?, reason_code = ?, message = ?, updated_at = ? WHERE id = ?', [$st, $reason, $msg === '' ? null : $msg, $now, $id]);
                flash('ok', ucfirst($st) . '. YUMI stops at its next check-in and shows: “' . ($msg ?: $reasons[$reason]['message']) . '”');
            }
            break;
        case 'extend':
        case 'until':
            [$ok, $paid, $text] = paid_until_request($l);
            if (!$ok) {
                flash('error', $text);
                return;
            }
            q('UPDATE licences SET paid_until = ?, updated_at = ? WHERE id = ?', [$paid, $now, $id]);
            flash('ok', $paid === null ? 'Done: no end date.' : 'Done: paid until ' . fmt_dt($paid) . '.');
            break;
        case 'limits':
            $dev = post_int('devices');
            $grace = post_int('grace');
            $check = post_int('check');
            $plan = post_str('plan', 60);
            if ($dev === null || $dev < 0 || $dev > 1000 || $grace === null || $grace < 1 || $grace > 8760 || $check === null || $check < 5 || $check > 1440 || $plan === '') {
                flash('error', 'Check the numbers: computers 0–1000, offline hours 1–8760, check-in minutes 5–1440.');
                return;
            }
            q('UPDATE licences SET plan_name = ?, devices_allowed = ?, offline_grace_hours = ?, check_every_minutes = ?, updated_at = ? WHERE id = ?', [$plan, $dev, $grace, $check, $now, $id]);
            flash('ok', 'Limits saved.');
            break;
        case 'features':
            q('UPDATE licences SET features = ?, updated_at = ? WHERE id = ?', [features_from_post(), $now, $id]);
            flash('ok', 'Plan switches saved.');
            break;
        case 'note':
            q('UPDATE licences SET note = ?, updated_at = ? WHERE id = ?', [post_str('note', 1000) ?: null, $now, $id]);
            flash('ok', 'Note saved.');
            return;
        case 'reset_key':
            if (empty($_POST['confirm'])) return;
            $key = generate_licence_key();
            $core = normalize_licence_key($key);
            q('UPDATE licences SET key_hash = ?, key_hint = ?, key_enc = ?, updated_at = ? WHERE id = ?', [licence_key_hash($core), licence_key_hint($core), licence_key_seal($key), $now, $id]);
            audit($actor, 'licence_key_replaced', $id);
            $_SESSION['new_key'] = [$l['public_id'], $key];
            return;
        case 'show_key':
            $key = licence_key_open($l['key_enc'] ?? null);
            if ($key === null) {
                flash('info', 'This key cannot be shown: it was made before keys could be shown again (or the key file in the private folder is missing). Use “Make a new key”.');
                return;
            }
            audit($actor, 'licence_key_viewed', $id);
            $_SESSION['show_key'] = [$l['public_id'], $key];
            return;
        case 'device_remove':
        case 'device_restore':
            $d = q_one('SELECT * FROM devices WHERE public_id = ? AND licence_id = ?', [post_str('device', 40), $id]);
            if (!$d) return;
            if (post_str('do', 30) === 'device_remove') {
                $reason = post_str('reason', 40);
                if (!isset($reasons[$reason])) $reason = 'device_removed';
                q("UPDATE devices SET status = 'removed', reason_code = ?, message = NULL WHERE id = ?", [$reason, $d['id']]);
                audit($actor, 'device_changed', $id, (int) $d['id'], ['before' => ['status' => $d['status']], 'after' => ['status' => 'removed', 'reason_code' => $reason]]);
                flash('ok', 'Computer removed. It stops at its next check-in.');
            } else {
                q("UPDATE devices SET status = 'active', reason_code = NULL, message = NULL, copy_flags = 0, last_copy_flag_at = NULL WHERE id = ?", [$d['id']]);
                audit($actor, 'device_changed', $id, (int) $d['id'], ['before' => ['status' => $d['status']], 'after' => ['status' => 'active']]);
                flash('ok', 'Computer restored.');
            }
            return;
        default:
            return;
    }
    $after = licence_snapshot(q_one('SELECT * FROM licences WHERE id = ?', [$id]));
    if ($before !== $after) audit($actor, 'licence_changed', $id, null, ['before' => array_diff_assoc($before, $after), 'after' => array_diff_assoc($after, $before)]);
}

function admin_activity(array $me, string $method): void
{
    if ($method === 'POST') {
        if (!is_owner($me)) {
            deny($me);
            return;
        }
        if (!csrf_ok()) {
            flash('error', 'The form expired. Please try again.');
            redirect('/activity');
            return;
        }
        if (!require_unlocked('/activity')) return;
        $choices = ['30' => 30, '90' => 90, '365' => 365, 'all' => 0];
        $older = post_str('older', 10);
        if (!isset($choices[$older]) || empty($_POST['confirm'])) {
            flash('error', 'Choose what to delete and tick the box to confirm.');
            redirect('/activity');
            return;
        }
        $n = $older === 'all'
            ? q('DELETE FROM audit_log')->rowCount()
            : q('DELETE FROM audit_log WHERE at < ?', [dt(time() - $choices[$older] * 86400)])->rowCount();
        // One entry stays as the record of the deletion.
        audit('admin:' . $me['email'], 'logs_deleted', null, null, ['older_than' => $older === 'all' ? 'everything' : $older . ' days', 'rows' => $n]);
        flash('ok', $n . ' activity entries deleted.');
        redirect('/activity');
        return;
    }
    $rows = q_all(activity_sql('') . ' ORDER BY a.id DESC LIMIT 300');
    $delete = '';
    if (is_owner($me)) {
        $delete = unlock_card($me, '/activity')
            . '<form method="post" action="' . e(url('/activity')) . '" class="card narrow">' . csrf_field()
            . '<h2>Delete activity</h2><p class="small">Removes old entries from this list and from each licence’s history. Licences, customers and computers are not touched.</p>'
            . '<label>Delete<select name="older"><option value="30">older than 30 days</option><option value="90">older than 90 days</option><option value="365">older than 1 year</option><option value="all">everything</option></select></label>'
            . '<label class="check"><input type="checkbox" name="confirm" value="1" required> Yes, delete these entries (this cannot be undone)</label>'
            . '<button class="danger">Delete</button></form>';
    }
    page('Activity', '<h1>Activity</h1><p class="muted">Every admin change, activation, check problem and login. Newest first.</p>' . $delete . activity_table($rows),
        nav_for($me, '/activity'));
}

function admin_settings(array $me, string $method, string $path): void
{
    if (!is_owner($me)) {
        deny($me);
        return;
    }
    if ($method === 'POST') {
        if (!csrf_ok()) {
            flash('error', 'The form expired. Please try again.');
            redirect('/settings');
            return;
        }
        if (!require_unlocked('/settings')) return;
        $actor = 'admin:' . $me['email'];
        if ($path === '/settings/backup-key') {
            admin_backup_key($actor);
            return;
        }
        if ($path === '/settings/updates') {
            admin_save_updates($actor);
            redirect('/settings');
            return;
        }
        if ($path === '/settings/reasons') {
            foreach (load_reasons() as $code => $r) {
                $t = post_str('title_' . $code, 80);
                $m = post_str('msg_' . $code, 300);
                if ($t !== '' && $m !== '' && ($t !== $r['title'] || $m !== $r['message'])) {
                    q('UPDATE reasons SET title = ?, message = ? WHERE code = ?', [$t, $m, $code]);
                    audit($actor, 'reason_changed', null, null, ['code' => $code, 'title' => $t, 'message' => $m]);
                }
            }
            $nc = strtolower(post_str('new_code', 40));
            if ($nc !== '') {
                $nt = post_str('new_title', 80);
                $nm = post_str('new_msg', 300);
                if (preg_match('/^[a-z][a-z0-9_]{2,39}$/', $nc) && $nt !== '' && $nm !== '') {
                    q('INSERT IGNORE INTO reasons (code, title, message, sort_order) VALUES (?, ?, ?, 500)', [$nc, $nt, $nm]);
                    audit($actor, 'reason_added', null, null, ['code' => $nc, 'title' => $nt]);
                } else {
                    flash('error', 'New reason: code a–z/0–9/_ (3–40), title and message are required.');
                }
            }
            flash('ok', 'Reasons saved.');
            redirect('/settings');
            return;
        }
        $vals = [
            'support_contact' => post_str('support_contact', 200),
            'locked_check_minutes' => (string) post_int('locked_check_minutes'),
            'warn_days' => (string) post_int('warn_days'),
            'copy_flag_limit' => (string) post_int('copy_flag_limit'),
            'display_timezone' => post_str('display_timezone', 60),
            'offline_until_paid' => post_str('offline_until_paid', 1) === '1' ? '1' : '0',
        ];
        $ok = $vals['support_contact'] !== ''
            && ctype_digit($vals['locked_check_minutes']) && (int) $vals['locked_check_minutes'] >= 1 && (int) $vals['locked_check_minutes'] <= 60
            && ctype_digit($vals['warn_days']) && (int) $vals['warn_days'] <= 60
            && ctype_digit($vals['copy_flag_limit']) && (int) $vals['copy_flag_limit'] >= 2 && (int) $vals['copy_flag_limit'] <= 20
            && in_array($vals['display_timezone'], timezone_identifiers_list(), true);
        if (!$ok) {
            flash('error', 'Check the values (support text required; locked check 1–60; warning days 0–60; copy limit 2–20; valid time zone such as Asia/Shanghai).');
        } else {
            $cur = load_settings();
            foreach ($vals as $k => $v) {
                if (($cur[$k] ?? null) !== $v) {
                    q('INSERT INTO settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)', [$k, $v]);
                    audit($actor, 'setting_changed', null, null, ['name' => $k, 'value' => $v]);
                }
            }
            flash('ok', 'Settings saved.');
        }
        redirect('/settings');
        return;
    }
    $s = load_settings();
    $keys = yumi_public_keys();
    $field = fn ($k, $label, $type = 'text', $extra = '') => '<label>' . e($label) . '<input name="' . e($k) . '" type="' . $type . '" value="' . e($s[$k] ?? '') . '" ' . $extra . '></label>';
    $reasonsRows = '';
    foreach (load_reasons() as $code => $r) {
        $reasonsRows .= '<tr><td><code>' . e($code) . '</code></td><td><input name="title_' . e($code) . '" maxlength="80" value="' . e($r['title']) . '"></td>'
            . '<td><input name="msg_' . e($code) . '" maxlength="300" value="' . e($r['message']) . '"></td></tr>';
    }
    $body = '<h1>Settings</h1>' . unlock_card($me, '/settings')
        . '<form method="post" action="' . e(url('/settings')) . '" class="card">' . csrf_field() . '<h2>General</h2>'
        . $field('support_contact', 'Support contact shown to locked customers', 'text', 'maxlength="200" required')
        . '<div class="grid2">' . $field('locked_check_minutes', 'When stopped, YUMI checks every (minutes)', 'number', 'min="1" max="60"')
        . $field('warn_days', 'Show “plan ends soon” this many days before', 'number', 'min="0" max="60"')
        . $field('copy_flag_limit', 'Copied-install warnings before a computer is stopped', 'number', 'min="2" max="20"')
        . $field('display_timezone', 'Time zone for this panel (e.g. Asia/Shanghai, UTC)', 'text', 'maxlength="60"') . '</div>'
        . '<label class="check"><input type="checkbox" name="offline_until_paid" value="1"' . (($s['offline_until_paid'] ?? '1') === '1' ? ' checked' : '') . '> '
        . 'Licences with a paid-until date keep working offline until that date (recommended). Licences with no end date use their own “Works offline for (hours)”.</label>'
        . '<button class="primary">Save</button></form>'
        . admin_updates_form($s)
        . '<form method="post" action="' . e(url('/settings/reasons')) . '" class="card">' . csrf_field()
        . '<h2>Reasons (the text customers see)</h2><table class="list"><tr><th>Code</th><th>Title (for you)</th><th>Message to customer</th></tr>' . $reasonsRows
        . '<tr><td><input name="new_code" placeholder="new_code" maxlength="40"></td><td><input name="new_title" placeholder="New reason title" maxlength="80"></td><td><input name="new_msg" placeholder="Message to customer" maxlength="300"></td></tr></table>'
        . '<button>Save reasons</button></form>'
        . '<div class="card"><h2>Signing keys (for the YUMI build)</h2>'
        . '<p>Public keys are safe to share. Send them to Claude for the YUMI build.</p>'
        . '<p><code class="copy">k1 ' . e($keys['k1'] ?? '?') . '</code> (live)</p>'
        . (isset($keys['k2'])
            ? '<p><code class="copy">k2 ' . e($keys['k2']) . '</code> (backup — its secret file is with you, not on this server)</p>'
            : '<form method="post" action="' . e(url('/settings/backup-key')) . '">' . csrf_field()
              . '<p>Create the <b>backup key</b> once. The secret part downloads to your computer and is <b>not</b> kept on this server — store it offline (USB). '
              . 'It lets you move to a new server without updating every YUMI.</p><button>Create backup key (download)</button></form>')
        . '</div>';
    page('Settings', $body, nav_for($me, '/settings'));
}

/** Asks npm for the file fingerprint of yumi-ai@<version>. Returns [integrity, null] or [null, problem text]. */
function npm_integrity(string $version): array
{
    $base = rtrim((string) (Yumi::$config['npm_registry'] ?? 'https://registry.npmjs.org'), '/');
    $url = $base . '/yumi-ai/' . rawurlencode($version);
    $ctx = stream_context_create(['http' => [
        'timeout' => 20,
        'ignore_errors' => true,
        'header' => "Accept: application/json\r\nUser-Agent: yumi-licence-admin\r\n",
    ]]);
    $raw = @file_get_contents($url, false, $ctx);
    $code = 0;
    $headers = function_exists('http_get_last_response_headers') ? (http_get_last_response_headers() ?? []) : ($http_response_header ?? []);
    foreach ($headers as $h) {
        if (preg_match('#^HTTP/\S+\s+(\d{3})#', $h, $m)) $code = (int) $m[1];
    }
    if ($raw === false || $code === 0) return [null, 'This server could not reach npm to check version ' . $version . '. Try again in a minute.'];
    if ($code === 404) return [null, 'Version ' . $version . ' of yumi-ai is not on npm. Publish it first, then save here.'];
    $j = json_decode((string) $raw, true);
    $integrity = is_array($j) ? ($j['dist']['integrity'] ?? null) : null;
    if ($code !== 200 || !is_string($integrity) || !preg_match('#^sha512-[A-Za-z0-9+/]{86}==$#', $integrity) || ($j['version'] ?? null) !== $version) {
        return [null, 'npm gave an unexpected answer for version ' . $version . ' (HTTP ' . $code . '). Try again later.'];
    }
    return [$integrity, null];
}

function admin_save_updates(string $actor): void
{
    $latest = post_str('update_latest', 32);
    $min = post_str('update_min', 32);
    $vals = [
        'update_latest' => $latest,
        'update_min' => $min,
        'update_notes_en' => post_str('update_notes_en', 300),
        'update_notes_zh' => post_str('update_notes_zh', 300),
        'update_integrity' => '',
    ];
    if ($latest === '' && $min !== '') {
        flash('error', 'A minimum version needs a latest version to update to.');
        return;
    }
    if (($latest !== '' && !is_yumi_version($latest)) || ($min !== '' && !is_yumi_version($min))) {
        flash('error', 'Write versions like 1.1.0 (or 1.1.0-beta.1).');
        return;
    }
    if ($min !== '' && version_compare($min, $latest, '>')) {
        flash('error', 'The minimum version cannot be newer than the latest version.');
        return;
    }
    if ($latest !== '') {
        [$integrity, $problem] = npm_integrity($latest);
        if ($integrity === null) {
            flash('error', $problem);
            return;
        }
        $vals['update_integrity'] = $integrity;
    }
    $cur = load_settings();
    foreach ($vals as $k => $v) {
        if (($cur[$k] ?? '') !== $v) {
            q('INSERT INTO settings (name, value) VALUES (?, ?) ON DUPLICATE KEY UPDATE value = VALUES(value)', [$k, $v]);
            audit($actor, 'setting_changed', null, null, ['name' => $k, 'value' => $v]);
        }
    }
    flash('ok', $latest === ''
        ? 'Update offers turned off.'
        : 'Saved. Computers see version ' . $latest . ' at their next licence check (within about an hour).');
}

function admin_updates_form(array $s): string
{
    $v = fn (string $k) => e((string) ($s[$k] ?? ''));
    $latest = (string) ($s['update_latest'] ?? '');
    $integrity = (string) ($s['update_integrity'] ?? '');
    $state = ($latest !== '' && $integrity !== '')
        ? '<p>Offering <b>' . e($latest) . '</b> (npm file fingerprint <code>' . e(substr($integrity, 0, 22)) . '…</code>).'
          . (($s['update_min'] ?? '') !== '' ? ' Computers below <b>' . $v('update_min') . '</b> must update before they can be used.' : ' Updating is voluntary.') . '</p>'
        : '<p class="muted">No update is offered right now.</p>';
    return '<form method="post" action="' . e(url('/settings/updates')) . '" class="card">' . csrf_field()
        . '<h2>YUMI AI updates</h2>' . $state
        . '<p class="muted">Publish the new version on npm first. When you save, this server checks the version on npm and remembers its file fingerprint; '
        . 'YUMI only installs a file with exactly that fingerprint. YUMI 1.1 and newer show an “Update now” button; 1.0 does not.</p>'
        . '<div class="grid2"><label>Latest version (empty = no update offered)<input name="update_latest" value="' . $v('update_latest') . '" maxlength="32" placeholder="1.1.0"></label>'
        . '<label>Minimum version (empty = voluntary; set only after you tested the latest)<input name="update_min" value="' . $v('update_min') . '" maxlength="32" placeholder="1.1.0"></label></div>'
        . '<label>What’s new — English (max 300 characters)<textarea name="update_notes_en" maxlength="300" rows="2">' . $v('update_notes_en') . '</textarea></label>'
        . '<label>What’s new — 中文 (max 300 characters)<textarea name="update_notes_zh" maxlength="300" rows="2">' . $v('update_notes_zh') . '</textarea></label>'
        . '<button class="primary">Save update settings</button></form>';
}

function admin_backup_key(string $actor): void
{
    $pub = Yumi::$private . '/keys/k2.public.txt';
    if (is_file($pub)) {
        flash('error', 'The backup key already exists. It can only be downloaded once.');
        redirect('/settings');
        return;
    }
    $kp = sodium_crypto_sign_keypair();
    $pk = b64u_enc(sodium_crypto_sign_publickey($kp));
    file_put_contents($pub, $pk . "\n", LOCK_EX);
    @chmod($pub, 0644);
    audit($actor, 'backup_key_created', null, null, ['kid' => 'k2', 'public' => $pk]);
    $txt = "YUMI AI licence BACKUP signing key (k2)\r\n"
        . "KEEP OFFLINE (USB stick / password manager). Never upload it to a website or send it in chat.\r\n"
        . "Use only if the live server or its key (k1) is lost: Claude will show how to switch to k2.\r\n\r\n"
        . "kid: k2\r\npublic: $pk\r\nsecret: " . base64_encode(sodium_crypto_sign_secretkey($kp)) . "\r\ncreated: " . gmdate('c') . "\r\n";
    header('Content-Type: text/plain; charset=utf-8');
    header('Content-Disposition: attachment; filename="YUMI-backup-key-k2-KEEP-OFFLINE.txt"');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo $txt;
}

function admin_admins(array $me, string $method): void
{
    if (!is_owner($me)) {
        deny($me);
        return;
    }
    if ($method === 'POST') {
        if (!csrf_ok()) {
            flash('error', 'The form expired. Please try again.');
            redirect('/admins');
            return;
        }
        if (!require_unlocked('/admins')) return;
        $actor = 'admin:' . $me['email'];
        $do = post_str('do', 20);
        $p1 = (string) ($_POST['pass1'] ?? '');
        $p2 = (string) ($_POST['pass2'] ?? '');
        $passOk = strlen($p1) >= 12 && $p1 === $p2;
        if ($do === 'add') {
            $email = strtolower(post_str('email', 255));
            $role = post_str('role', 20);
            if (!filter_var($email, FILTER_VALIDATE_EMAIL)) flash('error', 'Email is not valid.');
            elseif (!isset(ADMIN_ROLES[$role])) flash('error', 'Choose a role.');
            elseif (!$passOk) flash('error', 'Password: at least 12 characters, typed the same twice.');
            elseif (q_one('SELECT id FROM admin_users WHERE email = ?', [$email])) flash('error', 'There is already an admin with this email.');
            else {
                q('INSERT INTO admin_users (email, role, password_hash, totp_secret, created_at) VALUES (?, ?, ?, ?, ?)',
                    [$email, $role, password_hash($p1, PASSWORD_DEFAULT), base32_encode(random_bytes(20)), dt(time())]);
                audit($actor, 'admin_added', null, null, ['email' => $email, 'role' => $role]);
                flash('ok', 'Admin added. Give them this panel’s address, their email and the password; they can change the password under Account.');
            }
            redirect('/admins');
            return;
        }
        $u = q_one('SELECT * FROM admin_users WHERE id = ?', [post_int('admin') ?? 0]);
        if (!$u) {
            redirect('/admins');
            return;
        }
        $self = (int) $u['id'] === (int) $me['id'];
        $lastOwner = admin_role($u) === 'owner' && (int) q_val("SELECT COUNT(*) FROM admin_users WHERE role = 'owner'") <= 1;
        switch ($do) {
            case 'role':
                $role = post_str('role', 20);
                if (!isset(ADMIN_ROLES[$role])) flash('error', 'Choose a role.');
                elseif ($self) flash('error', 'You cannot change your own role.');
                elseif ($lastOwner && $role !== 'owner') flash('error', 'Keep at least one main admin.');
                else {
                    q('UPDATE admin_users SET role = ? WHERE id = ?', [$role, $u['id']]);
                    audit($actor, 'admin_role_changed', null, null, ['email' => $u['email'], 'role' => $role]);
                    flash('ok', 'Role changed.');
                }
                break;
            case 'password':
                if (!$passOk) flash('error', 'Password: at least 12 characters, typed the same twice.');
                else {
                    q('UPDATE admin_users SET password_hash = ?, failed_count = 0, locked_until = NULL WHERE id = ?', [password_hash($p1, PASSWORD_DEFAULT), $u['id']]);
                    audit($actor, 'admin_password_set', null, null, ['email' => $u['email']]);
                    flash('ok', 'New password set for ' . $u['email'] . '.');
                }
                break;
            case 'reset_2fa':
                q('UPDATE admin_users SET totp_secret = ?, totp_confirmed = 0, totp_last_step = 0 WHERE id = ?', [base32_encode(random_bytes(20)), $u['id']]);
                audit($actor, 'admin_2fa_reset', null, null, ['email' => $u['email']]);
                flash('ok', 'Authenticator removed for ' . $u['email'] . '. They can set up a new one under Account.');
                break;
            case 'remove':
                if ($self) flash('error', 'You cannot remove yourself.');
                elseif ($lastOwner) flash('error', 'Keep at least one main admin.');
                else {
                    q('DELETE FROM admin_users WHERE id = ?', [$u['id']]);
                    audit($actor, 'admin_removed', null, null, ['email' => $u['email'], 'role' => admin_role($u)]);
                    flash('ok', 'Admin removed. They are logged out at once.');
                }
                break;
        }
        redirect('/admins');
        return;
    }
    $opts = fn (string $sel) => implode('', array_map(fn ($r) => '<option value="' . e($r) . '"' . ($r === $sel ? ' selected' : '') . '>' . e(ADMIN_ROLES[$r]) . '</option>', array_keys(ADMIN_ROLES)));
    $f = fn (array $u, string $do, string $inner, string $cls = 'inline') => '<form method="post" action="' . e(url('/admins')) . '" class="' . $cls . '">' . csrf_field()
        . '<input type="hidden" name="admin" value="' . (int) $u['id'] . '"><input type="hidden" name="do" value="' . e($do) . '">' . $inner . '</form>';
    $t = '<table class="list"><tr><th>Admin</th><th>Role</th><th>Authenticator</th><th>Last login</th><th></th></tr>';
    foreach (q_all('SELECT * FROM admin_users ORDER BY (role = \'owner\') DESC, email') as $u) {
        $self = (int) $u['id'] === (int) $me['id'];
        $t .= '<tr><td>' . e($u['email']) . ($self ? ' <span class="muted">(you)</span>' : '') . '</td>'
            . '<td>' . ($self ? e(ADMIN_ROLES[admin_role($u)]) : $f($u, 'role', '<select name="role">' . $opts(admin_role($u)) . '</select><button>Save</button>')) . '</td>'
            . '<td>' . ((int) $u['totp_confirmed'] ? 'set up' . ($self ? '' : ' ' . $f($u, 'reset_2fa', '<button class="danger">Remove</button>')) : '<span class="muted">not set up</span>') . '</td>'
            . '<td class="small nowrap">' . e(fmt_dt($u['last_login_at'])) . '</td>'
            . '<td>' . ($self ? '' : '<details><summary>Set a new password</summary>' . $f($u, 'password', '<input name="pass1" type="password" minlength="12" required placeholder="new password (12+)" autocomplete="new-password">'
                . '<input name="pass2" type="password" minlength="12" required placeholder="again" autocomplete="new-password"><button>Set password</button>', 'stack') . '</details>'
                . $f($u, 'remove', '<button class="danger">Remove admin</button>')) . '</td></tr>';
    }
    $t .= '</table>';
    $body = '<h1>Admins</h1><p class="muted">Main admin: everything. Manager: create and change licences, show licence keys. Viewer: looks only (no keys, no changes).</p>'
        . unlock_card($me, '/admins') . '<div class="card">' . $t . '</div>'
        . '<form method="post" action="' . e(url('/admins')) . '" class="card narrow">' . csrf_field() . '<input type="hidden" name="do" value="add">'
        . '<h2>Add an admin</h2><label>Email<input name="email" type="email" required maxlength="255" autocomplete="off"></label>'
        . '<label>Role<select name="role">' . $opts('manager') . '</select></label>'
        . '<label>Password (12+ characters; give it to them, they can change it)<input name="pass1" type="password" minlength="12" required autocomplete="new-password"></label>'
        . '<label>Password again<input name="pass2" type="password" minlength="12" required autocomplete="new-password"></label>'
        . '<button class="primary">Add admin</button></form>';
    page('Admins', $body, nav_for($me, '/admins'));
}

function admin_account(array $me, string $method, string $path): void
{
    if ($method === 'POST') {
        if (!csrf_ok() || !password_verify((string) ($_POST['current'] ?? ''), $me['password_hash'])) {
            flash('error', 'Current password is wrong.');
            redirect('/account');
            return;
        }
        if ($path === '/account/reset-2fa') {
            q('UPDATE admin_users SET totp_secret = ?, totp_confirmed = 0 WHERE id = ?', [base32_encode(random_bytes(20)), $me['id']]);
            audit('admin:' . $me['email'], 'admin_2fa_reset');
            unset($_SESSION['admin_id']);
            session_regenerate_id(true);
            $_SESSION['pending_2fa'] = (int) $me['id'];
            redirect('/2fa-setup');
            return;
        }
        $n1 = (string) ($_POST['new1'] ?? '');
        $n2 = (string) ($_POST['new2'] ?? '');
        if (strlen($n1) < 12 || $n1 !== $n2) {
            flash('error', 'New password: at least 12 characters, typed the same twice.');
        } else {
            q('UPDATE admin_users SET password_hash = ? WHERE id = ?', [password_hash($n1, PASSWORD_DEFAULT), $me['id']]);
            audit('admin:' . $me['email'], 'admin_password_changed');
            flash('ok', 'Password changed.');
        }
        redirect('/account');
        return;
    }
    $body = '<h1>Account</h1><form method="post" action="' . e(url('/account')) . '" class="card narrow">' . csrf_field()
        . '<h2>Change password</h2><label>Current password<input name="current" type="password" required autocomplete="current-password"></label>'
        . '<label>New password (12+ characters)<input name="new1" type="password" minlength="12" required autocomplete="new-password"></label>'
        . '<label>New password again<input name="new2" type="password" minlength="12" required autocomplete="new-password"></label><button class="primary">Change password</button></form>'
        . '<form method="post" action="' . e(url('/account/reset-2fa')) . '" class="card narrow">' . csrf_field()
        . ((int) $me['totp_confirmed']
            ? '<h2>Authenticator app</h2><p>Set up. New phone? Set it up again (you will scan a new code).</p>'
            : '<h2>Authenticator app</h2><p>' . (is_owner($me) ? 'Not set up yet. You need it for risky actions (Settings, Admins, deleting logs).' : 'Not set up (optional for your role).') . '</p>')
        . '<label>Current password<input name="current" type="password" required autocomplete="current-password"></label>'
        . '<button' . ((int) $me['totp_confirmed'] ? ' class="danger">Set up again' : ' class="primary">Set up authenticator') . '</button></form>';
    page('Account', $body, nav_for($me, '/account'));
}

// ---------------------------------------------------------------- router

function yumi_admin(string $path, string $method): void
{
    web_session();
    try {
        yumi_upgrade_schema();
    } catch (Throwable $e) {
        error_log('YUMI database upgrade failed: ' . $e->getMessage());
        http_response_code(500);
        page('Database upgrade needed', '<div class="card narrow"><h1>Database upgrade needed</h1><p>The admin panel could not add its new database columns. '
            . 'Nothing was changed. Send this message to Claude: <code>' . e($e->getMessage()) . '</code></p></div>');
        return;
    }
    if ($path === '/login') {
        admin_login($method);
        return;
    }
    if ($path === '/2fa-setup') {
        admin_2fa_setup($method);
        return;
    }
    if ($path === '/logout' && $method === 'POST') {
        if (csrf_ok()) {
            $_SESSION = [];
            session_regenerate_id(true);
        }
        redirect('/login');
        return;
    }
    $me = current_admin();
    if (!$me) {
        redirect('/login');
        return;
    }
    if ($method === 'POST' && !csrf_ok() && !in_array($path, ['/licence', '/settings', '/settings/reasons', '/settings/updates', '/settings/backup-key', '/account', '/account/reset-2fa', '/licences/new', '/unlock', '/admins', '/activity'], true)) {
        http_response_code(403);
        return;
    }
    switch ($path) {
        case '/':
            admin_dashboard($me);
            return;
        case '/licences':
            admin_licences($me);
            return;
        case '/licences/new':
            admin_new_licence($me, $method);
            return;
        case '/licence':
            admin_licence($me, $method);
            return;
        case '/activity':
            admin_activity($me, $method);
            return;
        case '/admins':
            admin_admins($me, $method);
            return;
        case '/unlock':
            admin_unlock($me, $method);
            return;
        case '/settings':
        case '/settings/reasons':
        case '/settings/updates':
        case '/settings/backup-key':
            admin_settings($me, $method, $path);
            return;
        case '/account':
        case '/account/reset-2fa':
            admin_account($me, $method, $path);
            return;
    }
    http_response_code(404);
    page('Not found', '<h1>Page not found</h1>', nav_for($me, ''));
}
