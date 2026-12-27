import {
  mysqlTable,
  int,
  varchar,
  text,
  tinyint,
  datetime,
  index,
} from "drizzle-orm/mysql-core";
import { sql } from "drizzle-orm";

export const sysUsers = mysqlTable(
  "sys_users",
  {
    id: int("id").primaryKey().autoincrement(),
    username: varchar("username", { length: 64 }).notNull().unique(),
    password: varchar("password", { length: 255 }).notNull(),
    email: varchar("email", { length: 128 }),
    status: tinyint("status").default(1),
    singleSession: tinyint("single_session").notNull().default(0),
    twoFactorEnabled: tinyint("two_factor_enabled").notNull().default(0),
    twoFactorSecret: varchar("two_factor_secret", { length: 255 }),
    twoFactorBackupCodes: text("two_factor_backup_codes"),
    twoFactorConfirmedAt: datetime("two_factor_confirmed_at", { mode: "date" }),
    roleId: int("role_id"),
    remark: text("remark"),
    createdAt: datetime("created_at", { mode: "date" }).default(
      sql`(CURRENT_TIMESTAMP)`,
    ),
    updatedAt: datetime("updated_at", { mode: "date" }).default(
      sql`(CURRENT_TIMESTAMP)`,
    ),
  },
  (table) => ({
    usernameIdx: index("idx_users_username").on(table.username),
    roleIdIdx: index("idx_users_role_id").on(table.roleId),
  }),
);
