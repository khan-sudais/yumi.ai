-- YUMI AI licence database (MySQL 5.7+/8.x or MariaDB 10.4+). Created automatically by the setup page.
-- All times are UTC. No triggers (shared hosting does not allow them): the app writes audit_log itself.

CREATE TABLE IF NOT EXISTS customers (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email       VARCHAR(255)    NOT NULL,
  name        VARCHAR(255)    NULL,
  note        VARCHAR(1000)   NULL,
  created_at  DATETIME        NOT NULL,
  UNIQUE KEY uq_customers_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS reasons (
  code        VARCHAR(40)  NOT NULL PRIMARY KEY,
  title       VARCHAR(80)  NOT NULL,
  message     VARCHAR(300) NOT NULL,
  sort_order  SMALLINT     NOT NULL DEFAULT 100
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO reasons (code, title, message, sort_order) VALUES
 ('payment_overdue',   'Payment overdue',       'Your YUMI AI payment is overdue. Please renew to continue using YUMI AI.', 10),
 ('plan_ended',        'Plan ended',            'Your YUMI AI plan has ended. Please renew to continue using YUMI AI.', 20),
 ('suspended_by_admin','Suspended',             'Your YUMI AI licence has been suspended. Please contact support.', 30),
 ('refunded',          'Refunded',              'This YUMI AI licence was refunded and is no longer active.', 40),
 ('terms_violation',   'Terms of use violation','Your YUMI AI licence was blocked because the terms of use were broken. Please contact support.', 50),
 ('device_limit',      'Too many devices',      'This licence is already in use on the maximum number of devices. Remove a device or upgrade your plan.', 60),
 ('device_removed',    'Device removed',        'This computer was removed from your YUMI AI licence. Enter your licence key again or contact support.', 70),
 ('device_copied',     'Copied installation',   'This YUMI AI installation looks copied from another computer. Please contact support.', 80),
 ('other',             'Other (custom message)','Your YUMI AI licence is not active. Please contact support.', 999);

CREATE TABLE IF NOT EXISTS settings (
  name   VARCHAR(60)  NOT NULL PRIMARY KEY,
  value  VARCHAR(500) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO settings (name, value) VALUES
 ('support_contact',      'Contact your YUMI AI seller for support.'),
 ('locked_check_minutes', '5'),
 ('warn_days',            '7'),
 ('copy_flag_limit',      '3'),
 ('schema_version',       '2');

CREATE TABLE IF NOT EXISTS licences (
  id                   BIGINT UNSIGNED   NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id            VARCHAR(40)       NOT NULL,
  customer_id          BIGINT UNSIGNED   NOT NULL,
  key_hash             CHAR(64)          NOT NULL,
  key_hint             VARCHAR(40)       NOT NULL,
  key_enc              VARCHAR(255)      NULL,
  plan_name            VARCHAR(60)       NOT NULL DEFAULT 'Standard',
  status               ENUM('active','suspended','blocked') NOT NULL DEFAULT 'active',
  reason_code          VARCHAR(40)       NULL,
  message              VARCHAR(300)      NULL,
  devices_allowed      SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  paid_until           DATETIME          NULL,
  offline_grace_hours  SMALLINT UNSIGNED NOT NULL DEFAULT 72,
  check_every_minutes  SMALLINT UNSIGNED NOT NULL DEFAULT 60,
  features             TEXT              NULL,
  note                 VARCHAR(1000)     NULL,
  created_at           DATETIME          NOT NULL,
  updated_at           DATETIME          NOT NULL,
  UNIQUE KEY uq_licences_public_id (public_id),
  UNIQUE KEY uq_licences_key_hash (key_hash),
  KEY ix_licences_customer (customer_id),
  CONSTRAINT fk_licences_customer FOREIGN KEY (customer_id) REFERENCES customers (id),
  CONSTRAINT fk_licences_reason   FOREIGN KEY (reason_code) REFERENCES reasons (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS devices (
  id                 BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  public_id          VARCHAR(40)     NOT NULL,
  licence_id         BIGINT UNSIGNED NOT NULL,
  public_key         VARCHAR(64)     NOT NULL,
  key_fp             CHAR(43)        NOT NULL,
  name               VARCHAR(120)    NULL,
  os                 VARCHAR(60)     NULL,
  app_version        VARCHAR(40)     NULL,
  status             ENUM('active','removed','deactivated') NOT NULL DEFAULT 'active',
  reason_code        VARCHAR(40)     NULL,
  message            VARCHAR(300)    NULL,
  seq                INT UNSIGNED    NOT NULL DEFAULT 0,
  copy_flags         INT UNSIGNED    NOT NULL DEFAULT 0,
  last_copy_flag_at  DATETIME        NULL,
  first_seen         DATETIME        NOT NULL,
  last_seen          DATETIME        NULL,
  last_ip            VARCHAR(45)     NULL,
  check_count        INT UNSIGNED    NOT NULL DEFAULT 0,
  UNIQUE KEY uq_devices_public_id (public_id),
  UNIQUE KEY uq_devices_key_fp (key_fp),
  KEY ix_devices_licence (licence_id, status),
  CONSTRAINT fk_devices_licence FOREIGN KEY (licence_id) REFERENCES licences (id),
  CONSTRAINT fk_devices_reason  FOREIGN KEY (reason_code) REFERENCES reasons (code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_log (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  at          DATETIME        NOT NULL,
  actor       VARCHAR(120)    NOT NULL,
  action      VARCHAR(60)     NOT NULL,
  licence_id  BIGINT UNSIGNED NULL,
  device_id   BIGINT UNSIGNED NULL,
  detail      TEXT            NULL,
  KEY ix_audit_licence (licence_id, id),
  KEY ix_audit_at (at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_users (
  id               BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  email            VARCHAR(255)    NOT NULL,
  role             VARCHAR(20)     NOT NULL DEFAULT 'owner',
  password_hash    VARCHAR(255)    NOT NULL,
  totp_secret      VARCHAR(64)     NOT NULL,
  totp_confirmed   TINYINT(1)      NOT NULL DEFAULT 0,
  totp_last_step   BIGINT          NOT NULL DEFAULT 0,
  failed_count     INT UNSIGNED    NOT NULL DEFAULT 0,
  locked_until     DATETIME        NULL,
  created_at       DATETIME        NOT NULL,
  last_login_at    DATETIME        NULL,
  UNIQUE KEY uq_admin_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS rate_limits (
  k         VARCHAR(120) NOT NULL PRIMARY KEY,
  hits      INT UNSIGNED NOT NULL,
  reset_at  DATETIME     NOT NULL,
  KEY ix_rate_reset (reset_at)
) ENGINE=InnoDB DEFAULT CHARSET=ascii COLLATE=ascii_bin;
