-- Add per-user single-session switch and session_id tracking for online users
USE hono_elplus_admin;

SET @has_single_session := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'sys_users'
    AND COLUMN_NAME = 'single_session'
);
SET @sql_single_session := IF(
  @has_single_session = 0,
  'ALTER TABLE sys_users ADD COLUMN single_session TINYINT NOT NULL DEFAULT 0 COMMENT ''单点登录(1仅允许单端登录 0允许多端登录)'' AFTER status',
  'SELECT 1'
);
PREPARE stmt FROM @sql_single_session;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_session_id := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'sys_online_users'
    AND COLUMN_NAME = 'session_id'
);
SET @sql_session_id := IF(
  @has_session_id = 0,
  'ALTER TABLE sys_online_users ADD COLUMN session_id VARCHAR(64) NULL COMMENT ''关联认证会话ID'' AFTER user_id',
  'SELECT 1'
);
PREPARE stmt FROM @sql_session_id;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_user_id_idx := (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'sys_online_users'
    AND INDEX_NAME = 'idx_online_users_user_id'
);
SET @sql_user_id_idx := IF(
  @has_user_id_idx = 0,
  'CREATE INDEX idx_online_users_user_id ON sys_online_users(user_id)',
  'SELECT 1'
);
PREPARE stmt FROM @sql_user_id_idx;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_session_id_idx := (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'sys_online_users'
    AND INDEX_NAME = 'idx_online_users_session_id'
);
SET @sql_session_id_idx := IF(
  @has_session_id_idx = 0,
  'CREATE INDEX idx_online_users_session_id ON sys_online_users(session_id)',
  'SELECT 1'
);
PREPARE stmt FROM @sql_session_id_idx;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
