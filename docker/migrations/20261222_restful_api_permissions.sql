-- Migrate sys_api_permissions endpoints to RESTful /api/v1 resource conventions
-- while preserving all existing sys_role_api_permissions grants.
START TRANSACTION;

UPDATE sys_api_permissions SET method = 'DELETE', path = '/auth/sessions/current' WHERE code = 'api:auth:logout';

UPDATE sys_api_permissions SET method = 'GET', path = '/users' WHERE code = 'api:user:list';
UPDATE sys_api_permissions SET method = 'POST', path = '/users' WHERE code = 'api:user:create';
UPDATE sys_api_permissions SET method = 'PATCH', path = '/users/:id' WHERE code = 'api:user:update';
UPDATE sys_api_permissions SET method = 'DELETE', path = '/users/:id' WHERE code = 'api:user:delete';
UPDATE sys_api_permissions SET method = 'DELETE', path = '/users' WHERE code = 'api:user:batch-delete';
UPDATE sys_api_permissions SET method = 'PUT', path = '/users/:id/password' WHERE code = 'api:user:reset-password';
UPDATE sys_api_permissions SET method = 'GET', path = '/roles/options' WHERE code = 'api:user:list-roles';
UPDATE sys_api_permissions SET method = 'GET', path = '/users/:id/roles' WHERE code = 'api:user:list-role-ids';

UPDATE sys_api_permissions SET method = 'GET', path = '/roles' WHERE code = 'api:role:list';
UPDATE sys_api_permissions SET method = 'POST', path = '/roles' WHERE code = 'api:role:create';
UPDATE sys_api_permissions SET method = 'PATCH', path = '/roles/:id' WHERE code = 'api:role:update';
UPDATE sys_api_permissions SET method = 'DELETE', path = '/roles/:id' WHERE code = 'api:role:delete';
UPDATE sys_api_permissions SET method = 'GET', path = '/menus/options' WHERE code = 'api:role:list-menu';
UPDATE sys_api_permissions SET method = 'GET', path = '/roles/:id/menus' WHERE code = 'api:role:get-menu-ids';
UPDATE sys_api_permissions SET method = 'PUT', path = '/roles/:id/menus' WHERE code = 'api:role:save-menu';

UPDATE sys_api_permissions SET method = 'GET', path = '/api-permissions' WHERE code = 'api:role:list-api-permissions';
UPDATE sys_api_permissions SET method = 'POST', path = '/api-permissions' WHERE code = 'api:role:create-api-permission';
UPDATE sys_api_permissions SET method = 'PATCH', path = '/api-permissions/:id' WHERE code = 'api:role:update-api-permission';
UPDATE sys_api_permissions SET method = 'GET', path = '/api-permissions/roles' WHERE code = 'api:role:list-api-permission-roles';
UPDATE sys_api_permissions SET method = 'GET', path = '/roles/:id/api-permissions' WHERE code = 'api:role:get-api-permission-ids';
UPDATE sys_api_permissions SET method = 'PUT', path = '/roles/:id/api-permissions' WHERE code = 'api:role:save-api-permissions';

UPDATE sys_api_permissions SET method = 'GET', path = '/menus' WHERE code = 'api:menu:list';
UPDATE sys_api_permissions SET method = 'POST', path = '/menus' WHERE code = 'api:menu:create';
UPDATE sys_api_permissions SET method = 'PATCH', path = '/menus/:id' WHERE code = 'api:menu:update';
UPDATE sys_api_permissions SET method = 'DELETE', path = '/menus/:id' WHERE code = 'api:menu:delete';
UPDATE sys_api_permissions SET method = 'GET', path = '/routes' WHERE code = 'api:menu:get-routes';

UPDATE sys_api_permissions SET method = 'GET', path = '/online-users' WHERE code = 'api:monitor:online-list';
UPDATE sys_api_permissions SET method = 'DELETE', path = '/online-users/:id' WHERE code = 'api:monitor:force-offline';
UPDATE sys_api_permissions SET method = 'GET', path = '/login-logs' WHERE code = 'api:monitor:login-list';
UPDATE sys_api_permissions SET method = 'DELETE', path = '/login-logs/batch' WHERE code = 'api:monitor:login-delete';
UPDATE sys_api_permissions SET method = 'DELETE', path = '/login-logs' WHERE code = 'api:monitor:login-clear';
UPDATE sys_api_permissions SET method = 'GET', path = '/system-logs' WHERE code = 'api:monitor:system-list';
UPDATE sys_api_permissions SET method = 'GET', path = '/system-logs/:id' WHERE code = 'api:monitor:system-detail';
UPDATE sys_api_permissions SET method = 'DELETE', path = '/system-logs/batch' WHERE code = 'api:monitor:system-delete';
UPDATE sys_api_permissions SET method = 'DELETE', path = '/system-logs' WHERE code = 'api:monitor:system-clear';

UPDATE sys_api_permissions SET method = 'GET', path = '/dashboard/cards' WHERE code = 'api:dashboard:cards';
UPDATE sys_api_permissions SET method = 'GET', path = '/dashboard/map-points' WHERE code = 'api:dashboard:map';
UPDATE sys_api_permissions SET method = 'GET', path = '/profile' WHERE code = 'api:mine:get';
UPDATE sys_api_permissions SET method = 'PATCH', path = '/profile' WHERE code = 'api:mine:update';
UPDATE sys_api_permissions SET method = 'PUT', path = '/profile/password' WHERE code = 'api:mine:reset-password';

INSERT IGNORE INTO sys_api_permissions (code, name, module, method, path, sort) VALUES
  ('api:user:detail', '查询用户详情', '用户管理', 'GET', '/users/:id', 15),
  ('api:role:detail', '查询角色详情', '角色管理', 'GET', '/roles/:id', 15);

INSERT IGNORE INTO sys_role_api_permissions (role_id, api_permission_id)
SELECT role_row.id, permission.id
FROM sys_roles role_row
JOIN sys_api_permissions permission
  ON permission.code IN ('api:user:detail', 'api:role:detail')
WHERE role_row.code = 'admin';

INSERT IGNORE INTO sys_role_api_permissions (role_id, api_permission_id)
SELECT grant_row.role_id, detail_perm.id
FROM sys_role_api_permissions grant_row
JOIN sys_api_permissions list_perm
  ON list_perm.id = grant_row.api_permission_id AND list_perm.code = 'api:user:list'
JOIN sys_api_permissions detail_perm
  ON detail_perm.code = 'api:user:detail';

INSERT IGNORE INTO sys_role_api_permissions (role_id, api_permission_id)
SELECT grant_row.role_id, detail_perm.id
FROM sys_role_api_permissions grant_row
JOIN sys_api_permissions list_perm
  ON list_perm.id = grant_row.api_permission_id AND list_perm.code = 'api:role:list'
JOIN sys_api_permissions detail_perm
  ON detail_perm.code = 'api:role:detail';

COMMIT;
