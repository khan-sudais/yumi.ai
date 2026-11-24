<?php
// Encoding, Ed25519 (libsodium), licence-key format, ids. Protocol v1 — must match the YUMI client.
declare(strict_types=1);
defined('YUMI') || exit;

const YUMI_REQ_PREFIX = "YUMI-LIC-v1\n";
const YUMI_CROCKFORD = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const YUMI_JSON = JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR;

function b64u_enc(string $bin): string
{
    return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
}

function b64u_dec(string $s): ?string
{
    if ($s === '' || !preg_match('/^[A-Za-z0-9_-]+$/', $s)) return null;
    $bin = base64_decode(strtr($s, '-_', '+/') . str_repeat('=', (4 - strlen($s) % 4) % 4), true);
    return $bin === false ? null : $bin;
}

function sha256_b64u(string $data): string
{
    return b64u_enc(hash('sha256', $data, true));
}

/** Device request signature: Ed25519 over PREFIX + path + "\n" + raw body. */
function verify_request_sig(string $rawPk, string $path, string $body, $sigB64u): bool
{
    if (!is_string($sigB64u) || strlen($sigB64u) < 80 || strlen($sigB64u) > 100 || strlen($rawPk) !== 32) return false;
    $sig = b64u_dec($sigB64u);
    if ($sig === null || strlen($sig) !== 64) return false;
    try {
        return sodium_crypto_sign_verify_detached($sig, YUMI_REQ_PREFIX . $path . "\n" . $body, $rawPk);
    } catch (Throwable $e) {
        return false;
    }
}

/** Re-activation on the same computer: the OLD device key signs the NEW device public key. */
function verify_replace_sig(string $oldRawPk, string $newPkB64u, $sigB64u): bool
{
    if (!is_string($sigB64u) || strlen($sigB64u) < 80 || strlen($sigB64u) > 100 || strlen($oldRawPk) !== 32) return false;
    $sig = b64u_dec($sigB64u);
    if ($sig === null || strlen($sig) !== 64) return false;
    try {
        return sodium_crypto_sign_verify_detached($sig, YUMI_REQ_PREFIX . "replace\n" . $newPkB64u, $oldRawPk);
    } catch (Throwable $e) {
        return false;
    }
}

/** Compact JWS, EdDSA. $secretKey = 64-byte libsodium secret key. */
function sign_jws(array $payload, string $secretKey, string $kid): string
{
    $h = b64u_enc(json_encode(['alg' => 'EdDSA', 'typ' => 'JWT', 'kid' => $kid], YUMI_JSON));
    $p = b64u_enc(json_encode($payload, YUMI_JSON));
    return $h . '.' . $p . '.' . b64u_enc(sodium_crypto_sign_detached($h . '.' . $p, $secretKey));
}

function random_crockford(int $n): string
{
    $bytes = random_bytes($n);
    $out = '';
    for ($i = 0; $i < $n; $i++) $out .= YUMI_CROCKFORD[ord($bytes[$i]) & 31];
    return $out;
}

function generate_licence_key(): string
{
    $s = random_crockford(20);
    return 'YUMI-' . substr($s, 0, 5) . '-' . substr($s, 5, 5) . '-' . substr($s, 10, 5) . '-' . substr($s, 15, 5);
}

/** 20-char core or null. Accepts lower case, spaces, missing dashes, I/L->1, O->0. */
function normalize_licence_key($input): ?string
{
    if (!is_string($input) || strlen($input) > 64) return null;
    $s = preg_replace('/[\s-]/', '', strtoupper($input));
    if (str_starts_with($s, 'YUMI')) $s = substr($s, 4);
    $s = strtr($s, ['I' => '1', 'L' => '1', 'O' => '0']);
    if (strlen($s) !== 20) return null;
    for ($i = 0; $i < 20; $i++) if (strpos(YUMI_CROCKFORD, $s[$i]) === false) return null;
    return $s;
}

function licence_key_hash(string $core): string
{
    return hash('sha256', 'yumi-key-v1:' . $core);
}

function licence_key_hint(string $core): string
{
    return 'YUMI-' . substr($core, 0, 5) . '-…-' . substr($core, 15, 5);
}

function new_public_id(string $prefix): string
{
    return $prefix . '_' . strtolower(random_crockford(16));
}

function is_public_id($s, string $prefix): bool
{
    return is_string($s) && (bool) preg_match('/^' . $prefix . '_[0-9a-hjkmnp-tv-z]{16}$/', $s);
}

/** One-line plain text, control characters removed, length capped. */
function clean_text($v, int $max): ?string
{
    if (!is_string($v) || !mb_check_encoding($v, 'UTF-8')) return null;
    $s = trim((string) preg_replace('/[\x00-\x1F\x7F\x{2028}\x{2029}]/u', ' ', $v));
    return $s === '' ? null : mb_substr($s, 0, $max);
}

// ---- TOTP (RFC 6238, SHA-1, 30 s, 6 digits) for admin 2-factor login ----
function base32_encode(string $bin): string
{
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $bits = '';
    foreach (str_split($bin) as $c) $bits .= str_pad(decbin(ord($c)), 8, '0', STR_PAD_LEFT);
    $out = '';
    foreach (str_split($bits, 5) as $chunk) $out .= $alphabet[bindec(str_pad($chunk, 5, '0'))];
    return $out;
}

function base32_decode(string $s): string
{
    $alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
    $bits = '';
    foreach (str_split(strtoupper(preg_replace('/[^A-Za-z2-7]/', '', $s))) as $c) {
        $bits .= str_pad(decbin(strpos($alphabet, $c)), 5, '0', STR_PAD_LEFT);
    }
    $out = '';
    foreach (str_split($bits, 8) as $byte) if (strlen($byte) === 8) $out .= chr(bindec($byte));
    return $out;
}

function totp_at(string $secretB32, int $step): string
{
    $key = base32_decode($secretB32);
    $h = hash_hmac('sha1', pack('N2', 0, $step), $key, true);
    $o = ord($h[19]) & 0x0f;
    $n = ((ord($h[$o]) & 0x7f) << 24) | (ord($h[$o + 1]) << 16) | (ord($h[$o + 2]) << 8) | ord($h[$o + 3]);
    return str_pad((string) ($n % 1000000), 6, '0', STR_PAD_LEFT);
}

/** Returns the matching time step (window ±1) or null. */
function totp_match(string $secretB32, string $code, ?int $now = null): ?int
{
    if (!preg_match('/^\d{6}$/', $code)) return null;
    $step = intdiv($now ?? time(), 30);
    for ($d = -1; $d <= 1; $d++) {
        if (hash_equals(totp_at($secretB32, $step + $d), $code)) return $step + $d;
    }
    return null;
}

// ---------------------------------------------------------------- licence keys that can be shown again

/** 32-byte secret in the private folder (outside the website) that encrypts stored licence keys; made on first use. */
function keyview_secret(bool $create): ?string
{
    if (Yumi::$private === null) return null;
    $file = Yumi::$private . '/keys/keyview.secret';
    if (is_file($file)) {
        $raw = b64u_dec(trim((string) file_get_contents($file)));
        return $raw !== null && strlen($raw) === SODIUM_CRYPTO_SECRETBOX_KEYBYTES ? $raw : null;
    }
    if (!$create) return null;
    $raw = random_bytes(SODIUM_CRYPTO_SECRETBOX_KEYBYTES);
    $tmp = $file . '.tmp';
    if (@file_put_contents($tmp, b64u_enc($raw), LOCK_EX) === false) return null;
    @chmod($tmp, 0600);
    if (!@rename($tmp, $file)) return null;
    return $raw;
}

/** Encrypted copy of a licence key for the database, or null when the secret cannot be made. */
function licence_key_seal(string $key): ?string
{
    $secret = keyview_secret(true);
    if ($secret === null) return null;
    $nonce = random_bytes(SODIUM_CRYPTO_SECRETBOX_NONCEBYTES);
    return 'v1:' . b64u_enc($nonce . sodium_crypto_secretbox($key, $nonce, $secret));
}

/** The licence key from its encrypted copy, or null (no copy: made before S2, or the secret is missing). */
function licence_key_open(?string $enc): ?string
{
    if ($enc === null || !str_starts_with($enc, 'v1:')) return null;
    $secret = keyview_secret(false);
    $raw = b64u_dec(substr($enc, 3));
    if ($secret === null || $raw === null || strlen($raw) <= SODIUM_CRYPTO_SECRETBOX_NONCEBYTES) return null;
    $key = sodium_crypto_secretbox_open(substr($raw, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES), substr($raw, 0, SODIUM_CRYPTO_SECRETBOX_NONCEBYTES), $secret);
    return $key === false ? null : $key;
}

