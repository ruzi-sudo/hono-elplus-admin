ALTER TABLE `sys_users` ADD COLUMN `single_session` tinyint NOT NULL DEFAULT 0 COMMENT '单点登录(1仅允许单端登录 0允许多端登录)' AFTER `status`;
--> statement-breakpoint
ALTER TABLE `sys_online_users` ADD COLUMN `session_id` varchar(64) NULL COMMENT '关联认证会话ID' AFTER `user_id`;
--> statement-breakpoint
CREATE INDEX `idx_online_users_user_id` ON `sys_online_users` (`user_id`);
--> statement-breakpoint
CREATE INDEX `idx_online_users_session_id` ON `sys_online_users` (`session_id`);
