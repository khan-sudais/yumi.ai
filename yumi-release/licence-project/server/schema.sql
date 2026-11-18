-- YUMI AI licence database — MySQL 8.0+
-- Load once into an empty database (as the MySQL root/admin user, because it creates triggers):
--   mysql -u root -p yumi_licence < schema.sql
-- All times are UTC.
--
-- Who writes what:
--   * Licence API (this server)  : reads everything; writes devices + audit_log.
--   * Admin panel / admin.mjs    : writes customers, licences, devices (remove), settings, reasons.
--   * Triggers                   : record every admin change in audit_log automatically,
--                                  even when a row is edited by hand (e.g. phpMyAdmin).
--     Before updating, an admin tool may run  SET @yumi_actor = 'name';  to be named in the log.

CREATE TABLE customers (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email       VARCHAR(255)    NOT NULL,
  name        VARCHAR(255)    NULL,
  note        VARCHAR(1000)   NULL,
  created_at  DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_customers_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- The reason list the admin panel shows in its drop-down. message = default text shown to the customer.
CREATE TABLE reasons (
  code        VARCHAR(40)  NOT NULL PRIMARY KEY,
  title       VARCHAR(80)  NOT NULL,
  message     VARCHAR(300) NOT NULL,
  sort_order  SMALLINT     NOT NULL DEFAULT 100
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO reasons (code, title, message, sort_order) VALUES
 ('payment_overdue',   'Payment overdue',       'Your YUMI AI payment is overdue. Please renew to continue using YUMI AI.', 10),
 ('plan_ended',        'Plan ended',            'Your YUMI AI plan has ended. Please renew to continue using YUMI AI.', 20),
 ('suspended_by_admin','Suspended',             'Your YUMI AI licence has been suspended. Please contact support.', 30),
 ('refunded',          'Refunded',              'This YUMI AI licence was refunded and is no longer active.', 40),
 ('terms_violation',   'Terms of use violation','Your YUMI AI licence was blocked because the terms of use were broken. Please contact support.', 50),
 ('device_limit',      'Too many devices',      'This licence is already in use on the maximum number of devices. Remove a device or upgrade your plan.', 60),
 ('device_removed',    'Device removed',        'This computer was removed from your YUMI AI licence. Enter your licence key again or contact support.', 70),
 ('device_copied',     'Copied installation',   'This YUMI AI installation looks copied from another computer. Please contact support.', 80),
 ('other',             'Other (custom message)','Your YUMI AI licence is not active. Please contact support.', 999);

-- Key/value settings the server reads on every request (change any time, no restart).
CREATE TABLE settings (
  name   VARCHAR(60)  NOT NULL PRIMARY KEY,
  value  VARCHAR(500) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO settings (name, value) VALUES
 ('support_contact',      'Contact your YUMI AI seller for support.'),
 ('locked_check_minutes', '5'),
 ('warn_days',            '7'),
 ('copy_flag_limit',      '3');

CREATE TABLE licences (
  id                   BIGINT UNSIGNED   NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id            VARCHAR(40)       NOT NULL,
  customer_id          BIGINT UNSIGNED   NOT NULL,
  key_hash             CHAR(64)          NOT NULL,           -- SHA-256 of the licence key; the key itself is never stored
  key_hint             VARCHAR(40)       NOT NULL,           -- e.g. YUMI-7K3QD-…-ZX81A (for support/search)
  plan_name            VARCHAR(60)       NOT NULL DEFAULT 'Standard',
  status               ENUM('active','suspended','blocked') NOT NULL DEFAULT 'active',
  reason_code          VARCHAR(40)       NULL,               -- why suspended/blocked (from reasons)
  message              VARCHAR(300)      NULL,               -- custom text for the customer; NULL = reason default
  devices_allowed      SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  paid_until           DATETIME          NULL,               -- UTC; YUMI stops by itself at this time, even offline. NULL = no end date
  offline_grace_hours  SMALLINT UNSIGNED NOT NULL DEFAULT 72,  -- YUMI stops if it cannot reach the server this long
  check_every_minutes  SMALLINT UNSIGNED NOT NULL DEFAULT 60,  -- how often an active YUMI checks in
  features             JSON              NULL,               -- per-plan switches, e.g. {"channels": false}; NULL = everything on
  note                 VARCHAR(1000)     NULL,
  created_at           DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at           DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  UNIQUE KEY uq_licences_public_id (public_id),
  UNIQUE KEY uq_licences_key_hash (key_hash),
  KEY ix_licences_customer (customer_id),
  CONSTRAINT fk_licences_customer FOREIGN KEY (customer_id) REFERENCES customers (id),
  CONSTRAINT fk_licences_reason   FOREIGN KEY (reason_code) REFERENCES reasons (code),
  CONSTRAINT ck_licences_devices  CHECK (devices_allowed BETWEEN 0 AND 1000),
  CONSTRAINT ck_licences_grace    CHECK (offline_grace_hours BETWEEN 1 AND 8760),
  CONSTRAINT ck_licences_check    CHECK (check_every_minutes BETWEEN 5 AND 1440)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE devices (
  id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id          VARCHAR(40)     NOT NULL,
  licence_id         BIGINT UNSIGNED NOT NULL,
  public_key         VARCHAR(64)     NOT NULL,            -- device Ed25519 public key (base64url, 32 bytes)
  key_fp             CHAR(43)        NOT NULL,            -- SHA-256 of the public key (base64url)
  name               VARCHAR(120)    NULL,
  os                 VARCHAR(60)     NULL,
  app_version        VARCHAR(40)     NULL,
  status             ENUM('active','removed','deactivated') NOT NULL DEFAULT 'active',
  reason_code        VARCHAR(40)     NULL,
  message            VARCHAR(300)    NULL,
  seq                INT UNSIGNED    NOT NULL DEFAULT 0,  -- rolling check-in counter (copied-installation detection)
  copy_flags         INT UNSIGNED    NOT NULL DEFAULT 0,
  last_copy_flag_at  DATETIME        NULL,
  first_seen         DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  last_seen          DATETIME        NULL,
  last_ip            VARCHAR(45)     NULL,
  check_count        INT UNSIGNED    NOT NULL DEFAULT 0,
  UNIQUE KEY uq_devices_public_id (public_id),
  UNIQUE KEY uq_devices_key_fp (key_fp),
  KEY ix_devices_licence (licence_id, status),
  CONSTRAINT fk_devices_licence FOREIGN KEY (licence_id) REFERENCES licences (id),
  CONSTRAINT fk_devices_reason  FOREIGN KEY (reason_code) REFERENCES reasons (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Append-only history. The admin panel should only ever INSERT/SELECT here.
CREATE TABLE audit_log (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  at          DATETIME(3)     NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  actor       VARCHAR(120)    NOT NULL,
  action      VARCHAR(60)     NOT NULL,
  licence_id  BIGINT UNSIGNED NULL,
  device_id   BIGINT UNSIGNED NULL,
  detail      JSON            NULL,
  KEY ix_audit_licence (licence_id, at),
  KEY ix_audit_device (device_id, at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

DELIMITER //

CREATE TRIGGER trg_licences_ai AFTER INSERT ON licences FOR EACH ROW
BEGIN
  INSERT INTO audit_log (actor, action, licence_id, detail)
  VALUES (COALESCE(@yumi_actor, USER()), 'licence_created', NEW.id,
          JSON_OBJECT('plan', NEW.plan_name, 'status', NEW.status, 'devices_allowed', NEW.devices_allowed,
                      'paid_until', NEW.paid_until, 'offline_grace_hours', NEW.offline_grace_hours));
END//

CREATE TRIGGER trg_licences_au AFTER UPDATE ON licences FOR EACH ROW
BEGIN
  IF NOT (OLD.status <=> NEW.status AND OLD.reason_code <=> NEW.reason_code AND OLD.message <=> NEW.message
          AND OLD.devices_allowed <=> NEW.devices_allowed AND OLD.paid_until <=> NEW.paid_until
          AND OLD.offline_grace_hours <=> NEW.offline_grace_hours AND OLD.check_every_minutes <=> NEW.check_every_minutes
          AND OLD.plan_name <=> NEW.plan_name AND OLD.key_hash <=> NEW.key_hash AND OLD.features <=> NEW.features) THEN
    INSERT INTO audit_log (actor, action, licence_id, detail)
    VALUES (COALESCE(@yumi_actor, USER()), 'licence_changed', NEW.id,
            JSON_OBJECT(
              'before', JSON_OBJECT('status', OLD.status, 'reason_code', OLD.reason_code, 'message', OLD.message,
                                    'devices_allowed', OLD.devices_allowed, 'paid_until', OLD.paid_until,
                                    'offline_grace_hours', OLD.offline_grace_hours, 'check_every_minutes', OLD.check_every_minutes,
                                    'plan', OLD.plan_name, 'features', OLD.features, 'key_changed', NOT (OLD.key_hash <=> NEW.key_hash)),
              'after',  JSON_OBJECT('status', NEW.status, 'reason_code', NEW.reason_code, 'message', NEW.message,
                                    'devices_allowed', NEW.devices_allowed, 'paid_until', NEW.paid_until,
                                    'offline_grace_hours', NEW.offline_grace_hours, 'check_every_minutes', NEW.check_every_minutes,
                                    'plan', NEW.plan_name, 'features', NEW.features)));
  END IF;
END//

CREATE TRIGGER trg_devices_au AFTER UPDATE ON devices FOR EACH ROW
BEGIN
  IF NOT (OLD.status <=> NEW.status AND OLD.reason_code <=> NEW.reason_code AND OLD.message <=> NEW.message) THEN
    INSERT INTO audit_log (actor, action, licence_id, device_id, detail)
    VALUES (COALESCE(@yumi_actor, USER()), 'device_changed', NEW.licence_id, NEW.id,
            JSON_OBJECT('before', JSON_OBJECT('status', OLD.status, 'reason_code', OLD.reason_code, 'message', OLD.message),
                        'after',  JSON_OBJECT('status', NEW.status, 'reason_code', NEW.reason_code, 'message', NEW.message)));
  END IF;
END//

DELIMITER ;
