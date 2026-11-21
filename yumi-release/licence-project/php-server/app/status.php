<?php
// Database rows -> signed licence signal (protocol v1). The ONLY place that decides what a YUMI may do.
declare(strict_types=1);
defined('YUMI') || exit;

const YUMI_FEATURES = ['chat', 'channels', 'automations', 'skills'];

function clampi(int $v, int $lo, int $hi): int
{
    return max($lo, min($hi, $v));
}

function setting_int(array $settings, string $name, int $dflt): int
{
    $v = $settings[$name] ?? null;
    return ($v !== null && preg_match('/^-?\d+$/', (string) $v)) ? (int) $v : $dflt;
}

/** licences.features JSON -> all four switches (missing = on). */
function resolve_features($raw): array
{
    $obj = is_string($raw) ? json_decode($raw, true) : null;
    $out = [];
    foreach (YUMI_FEATURES as $f) $out[$f] = !(is_array($obj) && array_key_exists($f, $obj) && $obj[$f] === false);
    return $out;
}

function reason_text(array $reasons, string $code, ?string $custom): ?string
{
    if ($custom !== null && $custom !== '') return $custom;
    return $reasons[$code]['message'] ?? ($reasons['other']['message'] ?? null);
}

function compute_status(array $licence, array $device, int $rank, array $reasons, int $now): array
{
    if ($licence['status'] === 'blocked') {
        $code = $licence['reason_code'] ?: 'other';
        return ['blocked', $code, reason_text($reasons, $code, $licence['message'])];
    }
    if ($licence['status'] === 'suspended') {
        $code = $licence['reason_code'] ?: 'suspended_by_admin';
        return ['suspended', $code, reason_text($reasons, $code, $licence['message'])];
    }
    if ($device['status'] === 'removed') {
        $code = $device['reason_code'] ?: 'device_removed';
        return ['device_removed', $code, reason_text($reasons, $code, $device['message'])];
    }
    if ($device['status'] === 'deactivated') {
        return ['device_removed', 'device_removed', 'YUMI AI was deactivated on this computer. Enter your licence key to activate it again.'];
    }
    if ($rank > (int) $licence['devices_allowed']) {
        return ['suspended', 'device_limit', reason_text($reasons, 'device_limit', null)];
    }
    $paid = ts($licence['paid_until']);
    if ($paid !== null && $paid <= $now) {
        return ['expired', 'plan_ended', reason_text($reasons, 'plan_ended', null)];
    }
    return ['active', null, null];
}

function build_signal(array $licence, array $device, int $rank, int $seq, string $nonce): array
{
    $now = time();
    $reasons = load_reasons();
    $settings = load_settings();
    [$status, $code, $message] = compute_status($licence, $device, $rank, $reasons, $now);
    $support = $settings['support_contact'] ?? '';
    // How long YUMI keeps working when it cannot reach this server.
    // Default: a licence with a paid-until date works offline until that date (YUMI still stops ON that date, even offline).
    // No end date (or the setting turned off): "Works offline for (hours)" from the licence.
    $offlineUntil = $now + clampi((int) $licence['offline_grace_hours'], 1, 8760) * 3600;
    $paidTs = ts($licence['paid_until']);
    if ($status === 'active' && $paidTs !== null && $paidTs > $offlineUntil && setting_int($settings, 'offline_until_paid', 1) === 1) {
        $offlineUntil = $paidTs;
    }
    $payload = [
        'v' => 1,
        'typ' => 'yumi-licence',
        'iss' => Yumi::$config['issuer'] ?? 'yumi-licence',
        'lic' => $licence['public_id'],
        'dev' => $device['public_id'],
        'dfp' => $device['key_fp'],
        'status' => $status,
        'reason_code' => $code,
        'message' => $message,
        'support' => $support === '' ? null : mb_substr($support, 0, 500),
        'plan' => mb_substr((string) $licence['plan_name'], 0, 60),
        'devices_allowed' => (int) $licence['devices_allowed'],
        'paid_until' => ts($licence['paid_until']),
        'offline_until' => $offlineUntil,
        'check_every' => clampi((int) $licence['check_every_minutes'], 5, 1440) * 60,
        'check_every_locked' => clampi(setting_int($settings, 'locked_check_minutes', 5), 1, 60) * 60,
        'warn_days' => clampi(setting_int($settings, 'warn_days', 7), 0, 60),
        'features' => resolve_features($licence['features']),
        'seq' => $seq,
        'nonce' => $nonce,
        'iat' => $now,
    ];
    $upd = update_offer($settings);
    return $upd === null ? $payload : fit_update_offer($payload, $upd);
}

/** Version text YUMI understands: 1.2.3 or 1.2.3-beta.1 */
function is_yumi_version(string $v): bool
{
    return strlen($v) <= 32 && (bool) preg_match('/^\d{1,4}\.\d{1,4}\.\d{1,6}(-[0-9A-Za-z.-]{1,20})?$/', $v);
}

/** "YUMI AI updates" settings -> the signed offer (latest version + its npm file fingerprint, minimum version, notes). */
function update_offer(array $settings): ?array
{
    $latest = (string) ($settings['update_latest'] ?? '');
    $integrity = (string) ($settings['update_integrity'] ?? '');
    if (!is_yumi_version($latest) || !preg_match('#^sha512-[A-Za-z0-9+/]{86}==$#', $integrity)) return null;
    $min = (string) ($settings['update_min'] ?? '');
    $notes = function (string $k) use ($settings): ?string {
        $t = trim((string) ($settings[$k] ?? ''));
        return $t === '' ? null : mb_substr($t, 0, 300);
    };
    return [
        'latest' => $latest,
        'integrity' => $integrity,
        'min' => is_yumi_version($min) ? $min : null,
        'notes_en' => $notes('update_notes_en'),
        'notes_zh' => $notes('update_notes_zh'),
    ];
}

// YUMI 1.0 refuses a signal token longer than 4096 characters, so the offer must never push the token over it:
// notes are dropped first, then the whole offer (the licence itself always gets through).
const SIGNAL_PAYLOAD_MAX_BYTES = 2800; // payload JSON bytes; base64 + header + signature stays well under 4096

function fit_update_offer(array $payload, array $upd): array
{
    foreach ([$upd, ['notes_en' => null, 'notes_zh' => null] + $upd] as $candidate) {
        $try = $payload + ['upd' => $candidate];
        if (strlen(json_encode($try, YUMI_JSON)) <= SIGNAL_PAYLOAD_MAX_BYTES) return $try;
    }
    return $payload;
}

/** Device position among the licence's active devices (oldest = 1). */
function device_rank(array $device): int
{
    if ($device['status'] !== 'active') return 0;
    $n = (int) q_val(
        "SELECT COUNT(*) FROM devices WHERE licence_id = ? AND status = 'active' AND (first_seen < ? OR (first_seen = ? AND id < ?))",
        [$device['licence_id'], $device['first_seen'], $device['first_seen'], $device['id']]
    );
    return $n + 1;
}
