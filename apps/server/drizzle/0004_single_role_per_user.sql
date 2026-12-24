ALTER TABLE `sys_users` ADD COLUMN `role_id` int NULL COMMENT '角色ID' AFTER `single_session`;
--> statement-breakpoint
CREATE INDEX `idx_users_role_id` ON `sys_users` (`role_id`);
--> statement-breakpoint
UPDATE `sys_users` u
JOIN (
  SELECT
    ur.`user_id`,
    COALESCE(
      MAX(CASE WHEN r.`code` = 'admin' THEN r.`id` END),
      MIN(ur.`role_id`)
    ) AS `role_id`
  FROM `sys_user_roles` ur
  LEFT JOIN `sys_roles` r ON r.`id` = ur.`role_id`
  GROUP BY ur.`user_id`
) picked ON picked.`user_id` = u.`id`
SET u.`role_id` = picked.`role_id`
WHERE u.`role_id` IS NULL;
--> statement-breakpoint
DROP TABLE `sys_user_roles`;
--> statement-breakpoint
DELETE role_permission
FROM `sys_role_api_permissions` role_permission
INNER JOIN `sys_api_permissions` permission
  ON permission.`id` = role_permission.`api_permission_id`
WHERE permission.`code` = 'api:user:list-role-ids';
--> statement-breakpoint
DELETE FROM `sys_api_permissions`
WHERE `code` = 'api:user:list-role-ids';
