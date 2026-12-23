-- Add RESTful detail GET endpoints for menus and API permissions
-- so 201 Created Location headers resolve to valid resources.
START TRANSACTION;

INSERT IGNORE INTO sys_api_permissions (code, name, module, method, path, sort) VALUES
  ('api:menu:detail', '查询菜单详情', '菜单管理', 'GET', '/menus/:id', 15),
  ('api:role:detail-api-permission', '查询接口权限详情', '接口权限管理', 'GET', '/api-permissions/:id', 75);

INSERT IGNORE INTO sys_role_api_permissions (role_id, api_permission_id)
SELECT role_row.id, permission.id
FROM sys_roles role_row
JOIN sys_api_permissions permission
  ON permission.code IN ('api:menu:detail', 'api:role:detail-api-permission')
WHERE role_row.code = 'admin';

INSERT IGNORE INTO sys_role_api_permissions (role_id, api_permission_id)
SELECT grant_row.role_id, detail_perm.id
FROM sys_role_api_permissions grant_row
JOIN sys_api_permissions list_perm
  ON list_perm.id = grant_row.api_permission_id AND list_perm.code = 'api:menu:list'
JOIN sys_api_permissions detail_perm
  ON detail_perm.code = 'api:menu:detail';

INSERT IGNORE INTO sys_role_api_permissions (role_id, api_permission_id)
SELECT grant_row.role_id, detail_perm.id
FROM sys_role_api_permissions grant_row
JOIN sys_api_permissions list_perm
  ON list_perm.id = grant_row.api_permission_id AND list_perm.code = 'api:role:list-api-permissions'
JOIN sys_api_permissions detail_perm
  ON detail_perm.code = 'api:role:detail-api-permission';

COMMIT;
