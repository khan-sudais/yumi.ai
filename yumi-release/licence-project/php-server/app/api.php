<?php
// Licence API for YUMI: POST /v1/activate, /v1/refresh, /v1/deactivate; GET /v1/health.
declare(strict_types=1);
defined('YUMI') || exit;

const API_MAX_BODY = 8192;

final class ApiError extends Exception
{
    public int $http;
    public array $body;

    public function __construct(int $http, string $error, ?string $message = null)
    {
        parent::__construct($message ?? $error);
        $this->http = $http;
        $this->body = $message === null ? ['error' => $error] : ['error' => $error, 'message' => $message];
    }
}

function api_send(int $status, array $body): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    header('X-Content-Type-Options: nosniff');
    echo json_encode($body, YUMI_JSON);
}

function api_ip(): string
{
    return substr((string) ($_SERVER['REMOTE_ADDR'] ?? 'unknown'), 0, 45);
}

/** Runs $fn in a transaction; optional named lock held until after commit. */
function api_tx(callable $fn, ?string $lockName = null)
{
    $pdo = db();
    $locked = false;
    try {
        if ($lockName !== null) {
            if ((int) q_val('SELECT GET_LOCK(?, 10)', [$lockName]) !== 1) {
                throw new ApiError(503, 'busy', 'The licence server is busy. Please try again.');
            }
            $locked = true;
        }
        $pdo->beginTransaction();
        try {
            $out = $fn();
            $pdo->commit();
            return $out;
        } catch (Throwable $e) {
            if ($pdo->inTransaction()) $pdo->rollBack();
            throw $e;
        }
    } finally {
        if ($locked) {
            try {
                q('SELECT RELEASE_LOCK(?)', [$lockName]);
            } catch (Throwable $e) {
            }
        }
    }
}

function api_issue(array $licence, array $device, int $seq, string $nonce): array
{
    $payload = build_signal($licence, $device, device_rank($device), $seq, $nonce);
    return ['token' => sign_jws($payload, yumi_signing_key(), Yumi::$config['signing_kid'] ?? 'k1')];
}

function api_valid_nonce($n): bool
{
    return is_string($n) && (bool) preg_match('/^[A-Za-z0-9_-]{16,64}$/', $n);
}

function api_activate(array $json, string $body, $sig, string $ip, string $path): array
{
    if (!rate_hit("act:$ip", 30, 600)) throw new ApiError(429, 'rate_limited', 'Too many requests. Please wait a few minutes.');
    if (rate_count("fail:$ip") >= 10) throw new ApiError(429, 'too_many_attempts', 'Too many wrong licence keys. Please try again in one hour.');
    $pk = $json['device_public_key'] ?? null;
    $nonce = $json['nonce'] ?? null;
    if (!is_string($pk) || !preg_match('/^[A-Za-z0-9_-]{43}$/', $pk) || !api_valid_nonce($nonce)) throw new ApiError(400, 'bad_request');
    $rawPk = b64u_dec($pk);
    if ($rawPk === null || strlen($rawPk) !== 32) throw new ApiError(400, 'bad_request');
    if (!verify_request_sig($rawPk, $path, $body, $sig)) throw new ApiError(401, 'bad_signature');

    $invalid = 'This licence key is not valid. Please check it and try again.';
    $core = normalize_licence_key($json['licence_key'] ?? null);
    if ($core === null) {
        rate_hit("fail:$ip", 10, 3600);
        throw new ApiError(400, 'invalid_key', $invalid);
    }
    $known = q_one('SELECT id FROM licences WHERE key_hash = ?', [licence_key_hash($core)]);
    if (!$known) {
        rate_hit("fail:$ip", 10, 3600);
        throw new ApiError(404, 'invalid_key', $invalid);
    }
    $deviceName = clean_text($json['device_name'] ?? null, 120);
    $os = clean_text($json['os'] ?? null, 60);
    $appVersion = clean_text($json['app_version'] ?? null, 40);
    $fp = sha256_b64u($rawPk);
    $licId = (int) $known['id'];

    return api_tx(function () use ($licId, $json, $pk, $fp, $deviceName, $os, $appVersion, $ip, $nonce) {
        $licence = q_one('SELECT * FROM licences WHERE id = ?', [$licId]);
        $reasons = load_reasons();
        if ($licence['status'] === 'blocked') {
            throw new ApiError(403, 'licence_blocked', reason_text($reasons, $licence['reason_code'] ?: 'other', $licence['message']));
        }
        if ($licence['status'] === 'suspended') {
            throw new ApiError(403, 'licence_suspended', reason_text($reasons, $licence['reason_code'] ?: 'suspended_by_admin', $licence['message']));
        }
        $paid = ts($licence['paid_until']);
        if ($paid !== null && $paid <= time()) throw new ApiError(403, 'licence_expired', reason_text($reasons, 'plan_ended', null));

        // Re-activation on the same computer frees that computer's old seat (proved by the old device key).
        $rep = $json['replaces'] ?? null;
        if (is_array($rep) && is_public_id($rep['device_id'] ?? null, 'dev')) {
            $old = q_one('SELECT * FROM devices WHERE public_id = ? FOR UPDATE', [$rep['device_id']]);
            if ($old && (int) $old['licence_id'] === $licId && $old['status'] === 'active'
                && verify_replace_sig((string) b64u_dec($old['public_key']), $pk, $rep['sig'] ?? null)) {
                q("UPDATE devices SET status = 'deactivated' WHERE id = ?", [$old['id']]);
                audit('customer (re-activation on same computer)', 'device_replaced', $licId, (int) $old['id'], null);
            }
        }

        $device = q_one('SELECT * FROM devices WHERE key_fp = ? FOR UPDATE', [$fp]);
        if ($device) {
            if ((int) $device['licence_id'] !== $licId || $device['status'] !== 'active') throw new ApiError(409, 'device_key_used');
        } else {
            $used = (int) q_val("SELECT COUNT(*) FROM devices WHERE licence_id = ? AND status = 'active'", [$licId]);
            $allowed = (int) $licence['devices_allowed'];
            if ($used >= $allowed) {
                throw new ApiError(403, 'device_limit', reason_text($reasons, 'device_limit', null) . " ($used of $allowed in use)");
            }
            $now = dt(time());
            q("INSERT INTO devices (public_id, licence_id, public_key, key_fp, name, os, app_version, status, seq, first_seen, last_seen, last_ip)
               VALUES (?, ?, ?, ?, ?, ?, ?, 'active', 0, ?, ?, ?)",
                [new_public_id('dev'), $licId, $pk, $fp, $deviceName, $os, $appVersion, $now, $now, $ip]);
            $device = q_one('SELECT * FROM devices WHERE id = ?', [(int) db()->lastInsertId()]);
            audit('licence-api', 'device_activated', $licId, (int) $device['id'], ['name' => $deviceName, 'os' => $os, 'app_version' => $appVersion, 'ip' => $ip]);
        }
        $seq = (int) $device['seq'] + 1;
        q('UPDATE devices SET seq = ?, last_seen = ?, last_ip = ?, check_count = check_count + 1 WHERE id = ?', [$seq, dt(time()), $ip, $device['id']]);
        $device['seq'] = $seq;
        return api_issue($licence, $device, $seq, $nonce);
    }, 'yumi_lic_' . $licId);
}

function api_refresh(array $json, string $body, $sig, string $ip, string $path): array
{
    if (!rate_hit("ref:$ip", 600, 600)) throw new ApiError(429, 'rate_limited');
    $devId = $json['device_id'] ?? null;
    $lastSeq = $json['last_seq'] ?? null;
    $nonce = $json['nonce'] ?? null;
    if (!is_public_id($devId, 'dev') || !is_int($lastSeq) || $lastSeq < 0 || $lastSeq > 4294967295 || !api_valid_nonce($nonce)) {
        throw new ApiError(400, 'bad_request');
    }
    if (!rate_hit("dev:$devId", 60, 600)) throw new ApiError(429, 'rate_limited');
    $appVersion = clean_text($json['app_version'] ?? null, 40);

    return api_tx(function () use ($devId, $lastSeq, $nonce, $body, $sig, $ip, $path, $appVersion) {
        $device = q_one('SELECT * FROM devices WHERE public_id = ? FOR UPDATE', [$devId]);
        if (!$device) throw new ApiError(404, 'unknown_device');
        if (!verify_request_sig((string) b64u_dec($device['public_key']), $path, $body, $sig)) throw new ApiError(401, 'bad_signature');
        $licence = q_one('SELECT * FROM licences WHERE id = ?', [$device['licence_id']]);
        $now = time();

        // Copied-installation check: each check-in must present the counter from the previous answer.
        if ($device['status'] === 'active' && $lastSeq !== (int) $device['seq']) {
            $lastFlag = ts($device['last_copy_flag_at']);
            $flags = (($lastFlag !== null && $now - $lastFlag < 86400) ? (int) $device['copy_flags'] : 0) + 1;
            $limit = max(2, setting_int(load_settings(), 'copy_flag_limit', 3));
            q('UPDATE devices SET copy_flags = ?, last_copy_flag_at = ? WHERE id = ?', [$flags, dt($now), $device['id']]);
            audit('licence-api', 'possible_copy', (int) $device['licence_id'], (int) $device['id'],
                ['expected' => (int) $device['seq'], 'got' => $lastSeq, 'flags' => $flags, 'ip' => $ip]);
            $device['copy_flags'] = $flags;
            if ($flags >= $limit) {
                q("UPDATE devices SET status = 'removed', reason_code = 'device_copied', message = NULL WHERE id = ?", [$device['id']]);
                audit('licence-api (copy detection)', 'device_changed', (int) $device['licence_id'], (int) $device['id'],
                    ['before' => ['status' => 'active'], 'after' => ['status' => 'removed', 'reason_code' => 'device_copied']]);
                $device['status'] = 'removed';
                $device['reason_code'] = 'device_copied';
                $device['message'] = null;
            }
        }
        $seq = (int) $device['seq'] + 1;
        q('UPDATE devices SET seq = ?, last_seen = ?, last_ip = ?, app_version = COALESCE(?, app_version), check_count = check_count + 1 WHERE id = ?',
            [$seq, dt($now), $ip, $appVersion, $device['id']]);
        $device['seq'] = $seq;
        return api_issue($licence, $device, $seq, $nonce);
    });
}

function api_deactivate(array $json, string $body, $sig, string $ip, string $path): array
{
    if (!rate_hit("dea:$ip", 30, 600)) throw new ApiError(429, 'rate_limited');
    $devId = $json['device_id'] ?? null;
    if (!is_public_id($devId, 'dev') || !api_valid_nonce($json['nonce'] ?? null)) throw new ApiError(400, 'bad_request');
    return api_tx(function () use ($devId, $body, $sig, $ip, $path) {
        $device = q_one('SELECT * FROM devices WHERE public_id = ? FOR UPDATE', [$devId]);
        if (!$device) throw new ApiError(404, 'unknown_device');
        if (!verify_request_sig((string) b64u_dec($device['public_key']), $path, $body, $sig)) throw new ApiError(401, 'bad_signature');
        if ($device['status'] === 'active') {
            q("UPDATE devices SET status = 'deactivated', last_seen = ?, last_ip = ? WHERE id = ?", [dt(time()), $ip, $device['id']]);
            audit('customer (yumi licence deactivate)', 'device_changed', (int) $device['licence_id'], (int) $device['id'],
                ['before' => ['status' => 'active'], 'after' => ['status' => 'deactivated']]);
        }
        return ['ok' => true];
    });
}

function yumi_api(string $path, string $method): void
{
    try {
        if ($path === '/v1/health') {
            if ($method !== 'GET') throw new ApiError(405, 'method_not_allowed');
            if (!yumi_installed()) throw new ApiError(503, 'not_installed');
            api_send(200, ['ok' => true, 'time' => time()]);
            return;
        }
        $routes = ['/v1/activate' => 'api_activate', '/v1/refresh' => 'api_refresh', '/v1/deactivate' => 'api_deactivate'];
        if (!isset($routes[$path])) throw new ApiError(404, 'not_found');
        if ($method !== 'POST') throw new ApiError(405, 'method_not_allowed');
        if (!yumi_installed()) throw new ApiError(503, 'not_installed');
        $ct = strtolower((string) ($_SERVER['CONTENT_TYPE'] ?? $_SERVER['HTTP_CONTENT_TYPE'] ?? ''));
        if (!str_starts_with($ct, 'application/json')) throw new ApiError(415, 'unsupported_media_type');
        if ((int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > API_MAX_BODY) throw new ApiError(413, 'body_too_large');
        $body = (string) file_get_contents('php://input', false, null, 0, API_MAX_BODY + 1);
        if (strlen($body) > API_MAX_BODY) throw new ApiError(413, 'body_too_large');
        $json = json_decode($body, true);
        if (json_last_error() !== JSON_ERROR_NONE) throw new ApiError(400, 'bad_json');
        if (!is_array($json) || array_is_list($json)) throw new ApiError(400, 'bad_request');
        $out = $routes[$path]($json, $body, $_SERVER['HTTP_X_YUMI_SIGNATURE'] ?? null, api_ip(), $path);
        api_send(200, $out);
    } catch (ApiError $e) {
        api_send($e->http, $e->body);
    } catch (Throwable $e) {
        error_log('[yumi-api] ' . get_class($e) . ': ' . $e->getMessage());
        api_send(500, ['error' => 'server_error']);
    }
}
