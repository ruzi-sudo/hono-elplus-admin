-- Migrate from multi-role join table (sys_user_roles) to single role per user (sys_users.role_id)
USE hono_elplus_admin;

SET @has_role_id := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'sys_users'
    AND COLUMN_NAME = 'role_id'
);
SET @sql_add_role_id := IF(
  @has_role_id = 0,
  'ALTER TABLE sys_users ADD COLUMN role_id INT NULL COMMENT ''角色ID'' AFTER single_session',
  'SELECT 1'
);
PREPARE stmt FROM @sql_add_role_id;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_role_id_idx := (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'sys_users'
    AND INDEX_NAME = 'idx_users_role_id'
);
SET @sql_add_role_id_idx := IF(
  @has_role_id_idx = 0,
  'CREATE INDEX idx_users_role_id ON sys_users(role_id)',
  'SELECT 1'
);
PREPARE stmt FROM @sql_add_role_id_idx;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @has_user_roles_table := (
  SELECT COUNT(*)
  FROM information_schema.TABLES
  WHERE TABLE_SCHEMA = DATABASE()
    AND TABLE_NAME = 'sys_user_roles'
);
SET @sql_backfill_role_id := IF(
  @has_user_roles_table > 0,
  'UPDATE sys_users u JOIN (SELECT ur.user_id, COALESCE(MAX(CASE WHEN r.code = ''admin'' THEN r.id END), MIN(ur.role_id)) AS role_id FROM sys_user_roles ur LEFT JOIN sys_roles r ON r.id = ur.role_id GROUP BY ur.user_id) picked ON picked.user_id = u.id SET u.role_id = picked.role_id WHERE u.role_id IS NULL',
  'SELECT 1'
);
PREPARE stmt FROM @sql_backfill_role_id;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @sql_drop_user_roles := IF(
  @has_user_roles_table > 0,
  'DROP TABLE sys_user_roles',
  'SELECT 1'
);
PREPARE stmt FROM @sql_drop_user_roles;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

DELETE role_permission
FROM sys_role_api_permissions role_permission
INNER JOIN sys_api_permissions permission
  ON permission.id = role_permission.api_permission_id
WHERE permission.code = 'api:user:list-role-ids';

DELETE FROM sys_api_permissions
WHERE code = 'api:user:list-role-ids';
