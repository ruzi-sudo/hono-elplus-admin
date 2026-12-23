import { mysqlTable, int, varchar, text, tinyint, datetime, uniqueIndex, index } from 'drizzle-orm/mysql-core';
import { relations, sql } from 'drizzle-orm';

export const sysUsers = mysqlTable('sys_users', {
  id: int('id').primaryKey().autoincrement(),
  username: varchar('username', { length: 64 }).notNull().unique(),
  password: varchar('password', { length: 255 }).notNull(),
  email: varchar('email', { length: 128 }),
  status: tinyint('status').default(1),
  singleSession: tinyint('single_session').notNull().default(0),
  remark: text('remark'),
  createdAt: datetime('created_at', { mode: 'date' }).default(sql`(CURRENT_TIMESTAMP)`),
  updatedAt: datetime('updated_at', { mode: 'date' }).default(sql`(CURRENT_TIMESTAMP)`),
}, (table) => ({
  usernameIdx: index('idx_users_username').on(table.username),
}));

export const sysUserRoles = mysqlTable('sys_user_roles', {
  id: int('id').primaryKey().autoincrement(),
  userId: int('user_id').notNull(),
  roleId: int('role_id').notNull(),
}, (table) => ({
  userRoleUk: uniqueIndex('uk_user_role').on(table.userId, table.roleId),
  userIdIdx: index('idx_user_roles_user_id').on(table.userId),
  roleIdIdx: index('idx_user_roles_role_id').on(table.roleId),
}));
