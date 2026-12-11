import "../env";
import bcrypt from "bcryptjs";
import { and, eq } from "drizzle-orm";
import { closePool, getDb } from "@hono-elplus-admin/db";
import { sysRoles, sysUserRoles, sysUsers } from "@hono-elplus-admin/db/schema";

/** Create the first administrator atomically; never promote or reset an existing user. */
async function seedAdmin(): Promise<void> {
  const username = process.env.SEED_ADMIN_USERNAME?.trim() || "admin";
  const email = process.env.SEED_ADMIN_EMAIL?.trim() || "admin@pureadmin.cn";
  const password = process.env.SEED_ADMIN_PASSWORD ?? "admin123";
  if (password.length < 6 || password.length > 128)
    throw new Error("Administrator password must contain 6-128 characters");
  if (process.env.NODE_ENV === "production" && password === "admin123") {
    throw new Error("Production initialization requires a custom administrator password");
  }
  const db = await getDb();
  await db.transaction(async tx => {
    const [adminRole] = await tx
      .select({ id: sysRoles.id, status: sysRoles.status })
      .from(sysRoles)
      .where(eq(sysRoles.code, "admin"))
      .limit(1);
    // Roles, menus and API grants must come from the SQL baseline/migrations first.
    if (!adminRole || adminRole.status !== 1) {
      throw new Error("Active admin role missing; initialize SQL baseline/migrations before seed");
    }
    const [existing] = await tx
      .select({ id: sysUsers.id, status: sysUsers.status })
      .from(sysUsers)
      .where(eq(sysUsers.username, username))
      .limit(1)
      .for("update");
    if (existing) {
      const [binding] = await tx
        .select({ userId: sysUserRoles.userId })
        .from(sysUserRoles)
        .where(and(eq(sysUserRoles.userId, existing.id), eq(sysUserRoles.roleId, adminRole.id)))
        .limit(1);
      if (!binding || existing.status !== 1) {
        throw new Error(
          "Administrator username conflicts with an existing non-admin or disabled user; no changes made"
        );
      }
      console.log("[seed-admin] 管理员已存在，保留原密码与资料。");
      return;
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const [created] = await tx
      .insert(sysUsers)
      .values({
        username,
        password: passwordHash,
        email,
        status: 1,
        remark: "初始化管理员账号"
      })
      .$returningId();
    await tx.insert(sysUserRoles).values({ userId: created.id, roleId: adminRole.id });
    console.log("[seed-admin] 已使用本次密码创建管理员并绑定 admin 角色。");
  });
}

seedAdmin()
  .catch(() => {
    // Do not print database errors containing credentials or SQL password values.
    console.error(
      "[seed-admin] 初始化失败：检查角色基线、用户名冲突及数据库配置；不会重置现有账号。"
    );
    process.exitCode = 1;
  })
  .finally(closePool);
