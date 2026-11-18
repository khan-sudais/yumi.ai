<?php
// YUMI AI server — front controller.
// Upload this same folder to BOTH subdomain folders (licence and admin). Setup runs once on the admin address.
if (PHP_VERSION_ID < 80100) {
    http_response_code(500);
    header('Content-Type: text/plain; charset=utf-8');
    echo "YUMI AI server needs PHP 8.1 or newer. Choose it in hPanel -> PHP Configuration.\n";
    exit;
}
if (PHP_SAPI === 'cli-server') {
    $p = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
    if (preg_match('#^/assets/[A-Za-z0-9._-]+$#', $p) && is_file(__DIR__ . $p)) return false;
}
define('YUMI', 1);
require __DIR__ . '/app/bootstrap.php';
yumi_main();
