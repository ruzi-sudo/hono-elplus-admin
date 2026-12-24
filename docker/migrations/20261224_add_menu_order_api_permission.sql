-- ============================================================
-- Add menu reorder API permission (PUT /menus/order)
-- ============================================================

INSERT IGNORE INTO sys_api_permissions
    (code, name, module, method, path, sort)
VALUES
    ('api:menu:reorder', '排序菜单', '菜单管理', 'PUT', '/menus/order', 35);

INSERT IGNORE INTO sys_role_api_permissions (role_id, api_permission_id)
SELECT r.id, p.id
FROM sys_roles r
JOIN sys_api_permissions p
  ON r.code = 'admin'
 AND p.code = 'api:menu:reorder';
