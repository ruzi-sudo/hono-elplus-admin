ALTER TABLE `sys_users` ADD COLUMN `two_factor_enabled` tinyint NOT NULL DEFAULT 0 COMMENT '是否启用2FA(1启用 0未启用)' AFTER `single_session`;
--> statement-breakpoint
ALTER TABLE `sys_users` ADD COLUMN `two_factor_secret` varchar(255) NULL COMMENT 'AES-256-GCM加密后的TOTP密钥' AFTER `two_factor_enabled`;
--> statement-breakpoint
ALTER TABLE `sys_users` ADD COLUMN `two_factor_backup_codes` text NULL COMMENT '哈希后的2FA恢复码JSON数组' AFTER `two_factor_secret`;
--> statement-breakpoint
ALTER TABLE `sys_users` ADD COLUMN `two_factor_confirmed_at` datetime NULL COMMENT '2FA完成校验并启用的时间' AFTER `two_factor_backup_codes`;
--> statement-breakpoint
INSERT IGNORE INTO `sys_api_permissions` (`code`, `name`, `module`, `method`, `path`, `sort`) VALUES
('api:mine:two-factor-get', '查询个人2FA状态', '个人中心', 'GET', '/profile/two-factor', 40),
('api:mine:two-factor-setup', '初始化个人2FA绑定', '个人中心', 'POST', '/profile/two-factor/setup', 45),
('api:mine:two-factor-enable', '启用个人2FA', '个人中心', 'POST', '/profile/two-factor/enable', 50),
('api:mine:two-factor-disable', '关闭个人2FA', '个人中心', 'POST', '/profile/two-factor/disable', 55),
('api:mine:two-factor-recovery', '重置个人2FA恢复码', '个人中心', 'POST', '/profile/two-factor/recovery-codes', 60),
('api:user:reset-2fa', '重置用户2FA', '用户管理', 'DELETE', '/users/:id/two-factor', 65);
--> statement-breakpoint
INSERT IGNORE INTO `sys_role_api_permissions` (`role_id`, `api_permission_id`)
SELECT r.`id`, p.`id`
FROM `sys_roles` r
JOIN `sys_api_permissions` p ON r.`code` = 'admin'
WHERE p.`code` IN (
  'api:mine:two-factor-get',
  'api:mine:two-factor-setup',
  'api:mine:two-factor-enable',
  'api:mine:two-factor-disable',
  'api:mine:two-factor-recovery',
  'api:user:reset-2fa'
);
--> statement-breakpoint
INSERT IGNORE INTO `sys_role_api_permissions` (`role_id`, `api_permission_id`)
SELECT r.`id`, p.`id`
FROM `sys_roles` r
JOIN `sys_api_permissions` p ON r.`code` = 'common'
WHERE p.`code` IN (
  'api:mine:two-factor-get',
  'api:mine:two-factor-setup',
  'api:mine:two-factor-enable',
  'api:mine:two-factor-disable',
  'api:mine:two-factor-recovery'
);
--> statement-breakpoint
INSERT IGNORE INTO `sys_pages` (`id`, `parent_id`, `menu_type`, `title`, `rank`, `auths`, `status`) VALUES
(125, 6, 1, 'menus.btnResetTwoFactor', 7, 'system-user:reset-2fa', 1);
--> statement-breakpoint
INSERT IGNORE INTO `sys_role_pages` (`role_id`, `page_id`)
SELECT r.`id`, 125
FROM `sys_roles` r
WHERE r.`code` = 'admin';
