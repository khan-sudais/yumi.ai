<?php
// One-time setup page: database, private folder, signing key, first admin with 2-factor login.
declare(strict_types=1);
defined('YUMI') || exit;

require_once __DIR__ . '/web.php';

function setup_checks(): array
{
    $priv = yumi_private_target();
    $checks = [
        ['PHP 8.1 or newer', version_compare(PHP_VERSION, '8.1.0', '>='), 'PHP ' . PHP_VERSION . ' — choose PHP 8.1+ in hPanel → PHP Configuration'],
        ['sodium extension (signatures)', function_exists('sodium_crypto_sign_detached'), 'enable "sodium" in hPanel → PHP Configuration → PHP extensions'],
        ['pdo_mysql extension (database)', extension_loaded('pdo_mysql'), 'enable "pdo_mysql" in hPanel → PHP Configuration → PHP extensions'],
        ['mbstring extension', extension_loaded('mbstring'), 'enable "mbstring" in hPanel → PHP Configuration → PHP extensions'],
        ['private folder can be created outside the website', $priv !== null, 'no writable folder above public_html (' . yumi_home_dir() . ') — send this to Claude'],
    ];
    return $checks;
}

function setup_form(array $errors = [], array $old = []): void
{
    $host = request_host();
    $rows = '';
    $allOk = true;
    foreach (setup_checks() as [$label, $ok, $hint]) {
        $allOk = $allOk && $ok;
        $rows .= '<li class="' . ($ok ? 'ok' : 'bad') . '">' . ($ok ? '✔ ' : '✖ ') . e($label) . ($ok ? '' : ' — ' . e($hint)) . '</li>';
    }
    $https = request_is_https() || host_is_local($host);
    $err = '';
    foreach ($errors as $m) $err .= '<div class="flash error">' . e($m) . '</div>';
    $v = fn ($k, $d = '') => e($old[$k] ?? $d);
    $body = '<h1>YUMI AI server — setup</h1>'
        . '<p class="muted">This page appears only once. It connects your database, creates the secret signing key in a private folder '
        . 'outside the website, and creates your admin login with 2-step verification.</p>'
        . '<p>The admin panel will open only at <b>https://' . e($host) . '/</b></p>'
        . ($https ? '' : '<div class="flash error">This page is not using https. In hPanel turn on SSL for this subdomain first, then open https://' . e($host) . '/</div>')
        . '<h2>Checks</h2><ul class="checks">' . $rows . '</ul>' . $err
        . ($allOk && $https ? '<form method="post" action="' . e(url('/setup')) . '" class="card">' . csrf_field()
            . '<h2>1. Database (from hPanel → Databases → MySQL Databases)</h2>'
            . '<label>Database name<input name="db_name" required maxlength="64" value="' . $v('db_name') . '" autocomplete="off"></label>'
            . '<label>Database user<input name="db_user" required maxlength="64" value="' . $v('db_user') . '" autocomplete="off"></label>'
            . '<label>Database password<input name="db_pass" type="password" required maxlength="200" autocomplete="new-password"></label>'
            . '<h2>2. Your admin login</h2>'
            . '<label>Admin email<input name="admin_email" type="email" required maxlength="255" value="' . $v('admin_email') . '"></label>'
            . '<label>Admin password (at least 12 characters)<input name="admin_pass" type="password" required minlength="12" maxlength="200" autocomplete="new-password"></label>'
            . '<label>Admin password again<input name="admin_pass2" type="password" required minlength="12" maxlength="200" autocomplete="new-password"></label>'
            . '<h2>3. Support contact shown to locked customers</h2>'
            . '<label>Support text<input name="support" required maxlength="200" value="' . $v('support', 'Email: ') . '"></label>'
            . '<button class="primary">Set up</button></form>'
            : '<p class="muted">Fix the items marked ✖, then reload this page.</p>');
    page('Setup', $body);
}

function setup_run(): void
{
    $old = ['db_name' => post_str('db_name', 64), 'db_user' => post_str('db_user', 64), 'admin_email' => strtolower(post_str('admin_email', 255)), 'support' => post_str('support', 200)];
    $dbPass = (string) ($_POST['db_pass'] ?? '');
    $p1 = (string) ($_POST['admin_pass'] ?? '');
    $p2 = (string) ($_POST['admin_pass2'] ?? '');
    $errors = [];
    if (!csrf_ok()) $errors[] = 'The form expired. Please try again.';
    foreach (setup_checks() as [$label, $ok]) if (!$ok) $errors[] = 'Check failed: ' . $label;
    if (!preg_match('/^[A-Za-z0-9_]{1,64}$/', $old['db_name'])) $errors[] = 'Database name: letters, numbers and _ only.';
    if (!preg_match('/^[A-Za-z0-9_]{1,64}$/', $old['db_user'])) $errors[] = 'Database user: letters, numbers and _ only.';
    if (!filter_var($old['admin_email'], FILTER_VALIDATE_EMAIL)) $errors[] = 'Admin email is not valid.';
    if (strlen($p1) < 12) $errors[] = 'Admin password must be at least 12 characters.';
    if ($p1 !== $p2) $errors[] = 'The two admin passwords are different.';
    if ($old['support'] === '' || $old['support'] === 'Email:') $errors[] = 'Please enter the support contact text.';
    $host = request_host();
    if (preg_match('/^licen[cs]e\./', $host)) $errors[] = 'You opened the licence address. Run setup on your admin address (for example admin.yourdomain.com).';
    if ($errors) {
        setup_form($errors, $old);
        return;
    }

    $dbConf = ['host' => 'localhost', 'port' => 3306, 'name' => $old['db_name'], 'user' => $old['db_user'], 'pass' => $dbPass];
    if (getenv('YUMI_TEST_DB_SOCKET')) $dbConf['socket'] = getenv('YUMI_TEST_DB_SOCKET');
    try {
        $pdo = db_connect($dbConf);
    } catch (Throwable $ex) {
        setup_form(['Could not connect to the database. Check the name, user and password in hPanel → Databases. (' . mb_substr($ex->getMessage(), 0, 160) . ')'], $old);
        return;
    }
    Yumi::$pdo = $pdo;

    try {
        $sql = (string) file_get_contents(__DIR__ . '/schema.sql');
        $sql = preg_replace('/^--.*$/m', '', $sql);
        foreach (preg_split('/;\s*\n/', $sql) as $stmt) {
            if (trim($stmt) !== '') $pdo->exec($stmt);
        }
    } catch (Throwable $ex) {
        setup_form(['Creating the tables failed: ' . mb_substr($ex->getMessage(), 0, 200)], $old);
        return;
    }

    $priv = yumi_private_target();
    if ($priv === null) {
        setup_form(['No writable private folder outside the website.'], $old);
        return;
    }
    foreach (['', '/keys', '/logs'] as $sub) {
        if (!is_dir($priv . $sub) && !@mkdir($priv . $sub, 0700, true)) {
            setup_form(['Could not create the private folder ' . $priv . $sub], $old);
            return;
        }
    }
    @file_put_contents($priv . '/.htaccess', "Require all denied\nDeny from all\n");
    @file_put_contents($priv . '/index.html', '');
    if (!is_file($priv . '/keys/k1.secret')) {
        $kp = sodium_crypto_sign_keypair();
        file_put_contents($priv . '/keys/k1.secret', base64_encode(sodium_crypto_sign_secretkey($kp)) . "\n", LOCK_EX);
        chmod($priv . '/keys/k1.secret', 0600);
        file_put_contents($priv . '/keys/k1.public.txt', b64u_enc(sodium_crypto_sign_publickey($kp)) . "\n", LOCK_EX);
        chmod($priv . '/keys/k1.public.txt', 0644);
    }

    $now = dt(time());
    $secret = base32_encode(random_bytes(20));
    $hash = password_hash($p1, PASSWORD_DEFAULT);
    $existing = q_one('SELECT id FROM admin_users WHERE email = ?', [$old['admin_email']]);
    if ($existing) {
        q('UPDATE admin_users SET password_hash = ?, totp_secret = ?, totp_confirmed = 0, totp_last_step = 0, failed_count = 0, locked_until = NULL WHERE id = ?',
            [$hash, $secret, $existing['id']]);
        $adminId = (int) $existing['id'];
    } else {
        q('INSERT INTO admin_users (email, password_hash, totp_secret, created_at) VALUES (?, ?, ?, ?)', [$old['admin_email'], $hash, $secret, $now]);
        $adminId = (int) $pdo->lastInsertId();
    }
    q("INSERT INTO settings (name, value) VALUES ('support_contact', ?) ON DUPLICATE KEY UPDATE value = VALUES(value)", [$old['support']]);
    q("INSERT IGNORE INTO settings (name, value) VALUES ('display_timezone', 'UTC')");

    $config = [
        'db' => $dbConf,
        'admin_hosts' => [$host],
        'signing_kid' => 'k1',
        'issuer' => 'yumi-licence',
        'installed_at' => gmdate('c'),
        'server_version' => YUMI_SERVER_VERSION,
    ];
    $tmp = $priv . '/config.php.tmp';
    file_put_contents($tmp, "<?php\n// YUMI AI server configuration — SECRET. Do not share or upload anywhere else.\nreturn " . var_export($config, true) . ";\n", LOCK_EX);
    chmod($tmp, 0600);
    rename($tmp, $priv . '/config.php');
    Yumi::$config = $config;
    Yumi::$private = $priv;
    audit('setup (' . $old['admin_email'] . ')', 'setup_completed', null, null, ['admin_host' => $host, 'server_version' => YUMI_SERVER_VERSION]);

    session_regenerate_id(true);
    $_SESSION['setup_admin'] = $adminId;
    redirect('/setup/2fa');
}

function setup_2fa(string $method): void
{
    $adminId = (int) ($_SESSION['setup_admin'] ?? 0);
    $admin = $adminId ? q_one('SELECT * FROM admin_users WHERE id = ?', [$adminId]) : null;
    if (!$admin) {
        plain_404();
        return;
    }
    if ($method === 'POST') {
        $step = csrf_ok() ? totp_match($admin['totp_secret'], post_str('code', 10)) : null;
        if ($step !== null) {
            q('UPDATE admin_users SET totp_confirmed = 1, totp_last_step = ?, last_login_at = ? WHERE id = ?', [$step, dt(time()), $adminId]);
            audit('admin:' . $admin['email'], 'admin_2fa_confirmed');
            session_regenerate_id(true);
            unset($_SESSION['setup_admin']);
            $_SESSION['admin_id'] = $adminId;
            $_SESSION['login_at'] = $_SESSION['seen_at'] = time();
            $_SESSION['setup_done'] = 1;
            redirect('/setup/done');
            return;
        }
        flash('error', 'That code did not match. Check the time on your phone and try the newest code.');
    }
    require_once __DIR__ . '/admin.php';
    page('2-step verification', totp_setup_html($admin, url('/setup/2fa')));
}

function setup_done(): void
{
    if (empty($_SESSION['setup_done']) || empty($_SESSION['admin_id'])) {
        plain_404();
        return;
    }
    $keys = yumi_public_keys();
    $priv = Yumi::$private;
    $body = '<h1>Setup complete ✔</h1>'
        . '<div class="card"><h2>Next steps</h2><ol class="steps">'
        . '<li><b>Licence address:</b> upload the <b>same zip</b> into your <code>licence</code> subdomain folder and extract it. '
        . 'Then open <code>https://licence.yourdomain/v1/health</code> — it should show <code>{"ok":true,…}</code>.</li>'
        . '<li><b>Back up the private folder:</b> in hPanel File Manager, download <code>' . e($priv) . '</code> and keep it offline (USB). '
        . 'It holds the signing key; if it is lost, YUMI copies cannot be renewed until they are updated.</li>'
        . '<li><b>Backup key:</b> open <a href="' . e(url('/settings')) . '">Settings</a> → “Create backup key” and save that file offline too.</li>'
        . '<li>Send Claude this public key for the YUMI build (safe to share): <code class="copy">k1 ' . e($keys['k1'] ?? '?') . '</code></li>'
        . '</ol></div><p><a class="button primary" href="' . e(url('/')) . '">Open the admin panel</a></p>';
    unset($_SESSION['setup_done']);
    page('Setup complete', $body);
}

function yumi_setup(string $path, string $method): void
{
    web_session();
    if ($path === '/setup/2fa') {
        setup_2fa($method);
        return;
    }
    if ($path === '/setup/done') {
        setup_done();
        return;
    }
    if (yumi_installed()) {
        plain_404();
        return;
    }
    if (function_exists('sodium_crypto_sign_detached') === false || !extension_loaded('pdo_mysql')) {
        // still show the checks page
    }
    if ($method === 'POST' && $path === '/setup') {
        setup_run();
        return;
    }
    if ($path === '/' || $path === '/setup') {
        setup_form();
        return;
    }
    if (str_starts_with($path, '/assets/')) {
        plain_404();
        return;
    }
    redirect('/');
}
