-- Least-privilege MySQL users. Run as MySQL root AFTER schema.sql.
-- The setup script replaces the DB-name and the two password placeholders below with the database name
-- and long random passwords (they are written only into .env files on the server, never shown).
-- Nobody gets DELETE: history (audit_log) is append-only and devices/licences are never erased.

CREATE USER IF NOT EXISTS 'yumi_api'@'localhost' IDENTIFIED BY '__API_PASSWORD__';
GRANT SELECT ON `__DB__`.* TO 'yumi_api'@'localhost';
GRANT INSERT, UPDATE ON `__DB__`.devices TO 'yumi_api'@'localhost';
GRANT INSERT ON `__DB__`.audit_log TO 'yumi_api'@'localhost';

CREATE USER IF NOT EXISTS 'yumi_admin'@'localhost' IDENTIFIED BY '__ADMIN_PASSWORD__';
GRANT SELECT ON `__DB__`.* TO 'yumi_admin'@'localhost';
GRANT INSERT, UPDATE ON `__DB__`.customers TO 'yumi_admin'@'localhost';
GRANT INSERT, UPDATE ON `__DB__`.licences  TO 'yumi_admin'@'localhost';
GRANT UPDATE         ON `__DB__`.devices   TO 'yumi_admin'@'localhost';
GRANT INSERT, UPDATE ON `__DB__`.settings  TO 'yumi_admin'@'localhost';
GRANT INSERT, UPDATE ON `__DB__`.reasons   TO 'yumi_admin'@'localhost';
GRANT INSERT         ON `__DB__`.audit_log TO 'yumi_admin'@'localhost';
