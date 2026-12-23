-- Convert hardcoded Chinese titles in sys_pages (sidebar menus & button permissions) to i18n keys.
START TRANSACTION;

UPDATE sys_pages SET title = 'menus.pureHome' WHERE menu_type = 0 AND path IN ('/', '/welcome') AND title = '首页';
UPDATE sys_pages SET title = 'menus.pureSysManagement' WHERE menu_type = 0 AND path = '/system' AND title = '系统管理';
UPDATE sys_pages SET title = 'menus.pureUser' WHERE menu_type = 0 AND path = '/system/user/index' AND title = '用户管理';
UPDATE sys_pages SET title = 'menus.pureRole' WHERE menu_type = 0 AND path = '/system/role/index' AND title = '角色管理';
UPDATE sys_pages SET title = 'menus.pureSystemMenu' WHERE menu_type = 0 AND path = '/system/menu/index' AND title = '菜单管理';
UPDATE sys_pages SET title = 'menus.pureApiPermission' WHERE menu_type = 0 AND path = '/system/api-permission/index' AND title = '接口权限管理';
UPDATE sys_pages SET title = 'menus.pureSysMonitor' WHERE menu_type = 0 AND path = '/monitor' AND title = '系统监控';
UPDATE sys_pages SET title = 'menus.pureOnlineUser' WHERE menu_type = 0 AND path = '/monitor/online-user' AND title = '在线用户';
UPDATE sys_pages SET title = 'menus.pureLoginLog' WHERE menu_type = 0 AND path = '/monitor/login-logs' AND title = '登录日志';
UPDATE sys_pages SET title = 'menus.pureSystemLog' WHERE menu_type = 0 AND path = '/monitor/system-logs' AND title = '系统日志';

UPDATE sys_pages SET title = 'menus.btnViewDetail' WHERE menu_type = 1 AND auths = 'welcome:view' AND title = '查看详情';
UPDATE sys_pages SET title = 'menus.btnAddUser' WHERE menu_type = 1 AND auths = 'system-user:add' AND title = '新增用户';
UPDATE sys_pages SET title = 'menus.btnBatchDelete' WHERE menu_type = 1 AND auths IN ('system-user:batch-delete', 'login-log:batch-delete', 'system-log:batch-delete') AND title = '批量删除';
UPDATE sys_pages SET title = 'menus.btnEdit' WHERE menu_type = 1 AND auths IN ('system-user:edit', 'system-role:edit', 'system-menu:edit') AND title = '修改';
UPDATE sys_pages SET title = 'menus.btnDelete' WHERE menu_type = 1 AND auths IN ('system-user:delete', 'system-role:delete', 'system-menu:delete') AND title = '删除';
UPDATE sys_pages SET title = 'menus.btnResetPassword' WHERE menu_type = 1 AND auths = 'system-user:reset-password' AND title = '重置密码';
UPDATE sys_pages SET title = 'menus.btnAssignRole' WHERE menu_type = 1 AND auths = 'system-user:assign-role' AND title = '分配角色';
UPDATE sys_pages SET title = 'menus.btnAddRole' WHERE menu_type = 1 AND auths = 'system-role:add' AND title = '新增角色';
UPDATE sys_pages SET title = 'menus.btnPermission' WHERE menu_type = 1 AND auths = 'system-role:configure-permission' AND title = '权限';
UPDATE sys_pages SET title = 'menus.btnSavePermission' WHERE menu_type = 1 AND auths = 'system-role:save-permission' AND title = '保存权限配置';
UPDATE sys_pages SET title = 'menus.btnAddMenu' WHERE menu_type = 1 AND auths = 'system-menu:add' AND title = '新增菜单';
UPDATE sys_pages SET title = 'menus.btnAddChildMenu' WHERE menu_type = 1 AND auths = 'system-menu:add-child' AND title = '新增子菜单';
UPDATE sys_pages SET title = 'menus.btnForceLogout' WHERE menu_type = 1 AND auths = 'online-user:force-logout' AND title = '强退';
UPDATE sys_pages SET title = 'menus.btnClearLogs' WHERE menu_type = 1 AND auths IN ('login-log:clear', 'system-log:clear') AND title = '清空日志';
UPDATE sys_pages SET title = 'menus.btnDetail' WHERE menu_type = 1 AND auths = 'system-log:view' AND title = '详情';
UPDATE sys_pages SET title = 'menus.btnAddApi' WHERE menu_type = 1 AND auths = 'system-api-permission:add' AND title = '新增接口';
UPDATE sys_pages SET title = 'menus.btnSaveGrants' WHERE menu_type = 1 AND auths = 'system-api-permission:save' AND title = '保存授权';

COMMIT;
