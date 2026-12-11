import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import mysql from "mysql2/promise";
import { test } from "node:test";
import { integrationResources } from "./resources.ts";

type Row = Record<string, unknown> & { id: number };
type Page = { list: Row[]; total: number };
type Session = { accessToken: string; refreshToken: string };
type Permission = Row & { method: string; path: string };

// Check ownership before importing any application module that can open a connection.
const resources = integrationResources();

test("isolated business API: CRUD, grants, profile, passwords, audit and revocation", async t => {
  const { app } = await import("../../src/routes/app.route.ts");
  const { drainBackgroundTasks } = await import("../../src/service/background-tasks.ts");
  const { closeRedisConnections } = await import("../../src/service/redis.service.ts");
  const { closePool } = await import("@hono-elplus-admin/db");
  const suffix = randomUUID().slice(0, 8);
  const username = `business-${suffix}`;
  const password = `initial-${randomUUID()}`;
  const replacement = `replacement-${randomUUID()}`;
  let admin: Session;
  let member: Session;
  let roleId: number;
  let userId: number;
  let menuId: number;
  let childId: number;
  let adminId: number;
  let adminRoleId: number;
  let permissions: Permission[];
  let grants: number[];

  // Assertions never print response bodies: login and refresh responses contain credentials.
  const request = async (
    path: string,
    body?: unknown,
    token?: string,
    status = 200,
    requestId = `business-${randomUUID()}`
  ) => {
    const response = await app.request(`/api${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Request-Id": requestId,
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    assert.equal(response.status, status, `${path}: unexpected HTTP status`);
    const result = await response.json();
    assert.equal(typeof result.code, "number", `${path}: business code required`);
    assert.equal(response.headers.get("x-request-id"), requestId);
    if (status === 200) assert.equal(result.code, 0, `${path}: expected business success`);
    else assert.notEqual(result.code, 0, `${path}: expected business failure`);
    return result;
  };
  const asAdmin = async (path: string, body?: unknown) =>
    (await request(path, body, admin.accessToken)).data;
  const signIn = async (name: string, secret: string): Promise<Session> => {
    const { data } = await request("/login", { username: name, password: secret });
    assert.ok(typeof data.accessToken === "string" && data.accessToken.length > 0);
    assert.ok(typeof data.refreshToken === "string" && data.refreshToken.length > 0);
    assert.notEqual(data.accessToken, data.refreshToken, "refresh must be independent from access");
    assert.match(data.refreshToken, /^[A-Za-z0-9_-]{43}$/);
    return data;
  };
  const permissionId = (method: string, path: string) => {
    const permission = permissions.find(row => row.method === method && row.path === path);
    assert.ok(permission, `seed must contain ${method} ${path}`);
    return permission.id;
  };
  const setGrants = (apiPermissionIds: number[]) =>
    asAdmin("/role/save-api-permissions", { id: roleId, apiPermissionIds });

  try {
    await t.test("anonymous business access fails before validation", async () => {
      await request("/mine", undefined, undefined, 401);
      await request("/user/create", {}, undefined, 401);
      await request("/role/save-menu", {}, undefined, 401);
      admin = await signIn("admin", "first-custom-123");
      const mine = await asAdmin("/mine");
      adminId = mine.id;
      adminRoleId = mine.roleIds[0];
      permissions = await asAdmin("/role-api-permissions");
    });

    await t.test("role and user CRUD validate duplicates and persist bindings", async () => {
      const role = { name: `Business ${suffix}`, code: `business-${suffix}`, status: 1 };
      roleId = (await asAdmin("/role/create", role)).id;
      await request("/role/create", role, admin.accessToken, 400);
      await asAdmin("/role/update", { id: roleId, remark: "integration role" });
      const roles: Page = await asAdmin("/role", { code: role.code });
      assert.equal(roles.total, 1);
      assert.equal(roles.list[0].remark, "integration role");
      await request("/role/delete", { id: adminRoleId }, admin.accessToken, 400);

      const input = {
        username,
        password,
        email: `${username}@example.invalid`,
        roleIds: [roleId, roleId]
      };
      await request("/user/create", { ...input, password: "x" }, admin.accessToken, 400);
      userId = (await asAdmin("/user/create", input)).id;
      await request("/user/create", input, admin.accessToken, 400);
      assert.deepEqual(await asAdmin("/list-role-ids", { userId }), [roleId]);
      await asAdmin("/user/update", { id: userId, remark: "updated by admin" });
      const users: Page = await asAdmin("/user", { username });
      assert.equal(users.total, 1);
      assert.equal(users.list[0].remark, "updated by admin");
      assert.equal("password" in users.list[0], false);
      member = await signIn(username, password);
      await request("/mine", undefined, member.accessToken, 403);
    });

    await t.test("all list endpoints enforce pagination before querying", async () => {
      for (const path of ["/user", "/role", "/online-logs", "/login-logs", "/system-logs"]) {
        await request(path, { pageSize: 200 }, admin.accessToken);
        for (const pageSize of [201, 100000, 0, -1, 1.5]) {
          await request(path, { pageSize }, admin.accessToken, 400);
        }
      }
    });

    await t.test(
      "access cannot refresh, independent refresh rotates with one concurrent winner",
      async () => {
        await request("/refresh-token", { refreshToken: member.accessToken }, undefined, 401);
        const original = member.refreshToken;
        const attempts = await Promise.all(
          Array.from({ length: 2 }, () =>
            app.request("/api/refresh-token", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ refreshToken: original })
            })
          )
        );
        assert.equal(attempts.filter(response => response.status === 200).length, 1);
        assert.ok(attempts.every(response => [200, 401, 503].includes(response.status)));
        const winner = attempts.find(response => response.status === 200)!;
        member = { ...member, ...(await winner.json()).data };
        assert.notEqual(member.refreshToken, original);
        await request("/refresh-token", { refreshToken: original }, undefined, 401);
      }
    );

    await t.test("API grants take effect immediately, validate IDs and deduplicate", async () => {
      grants = [
        ["GET", "/mine"],
        ["GET", "/get-async-routes"],
        ["POST", "/mine/update"],
        ["POST", "/mine/reset-password"],
        ["POST", "/logout"],
        ["POST", "/user/update"],
        ["POST", "/user/delete"],
        ["POST", "/user/batch-delete"],
        ["POST", "/user/reset-password"],
        ["POST", "/role/save-menu"],
        ["POST", "/role/save-api-permissions"],
        ["POST", "/role-api-permissions/create"]
      ].map(([method, path]) => permissionId(method, path));
      await setGrants([...grants, grants[0]]);
      const assigned = await asAdmin("/role-api-permission-ids", { id: roleId });
      assert.deepEqual(assigned.apiPermissionIds.toSorted(), grants.toSorted());
      assert.equal((await request("/mine", undefined, member.accessToken)).data.id, userId);
      await request(
        "/role/save-api-permissions",
        { id: roleId, apiPermissionIds: [...grants, 2147483647] },
        admin.accessToken,
        400
      );
      assert.deepEqual(
        (await asAdmin("/role-api-permission-ids", { id: roleId })).apiPermissionIds.toSorted(),
        grants.toSorted(),
        "invalid replacement must preserve existing grants"
      );
      await setGrants(grants.slice(1));
      await request("/mine", undefined, member.accessToken, 403);
      await setGrants(grants);
      await request("/mine", undefined, member.accessToken);
      await asAdmin("/role/update", { id: roleId, status: 0 });
      await request("/mine", undefined, member.accessToken, 403);
      await asAdmin("/role/update", { id: roleId, status: 1 });
      await request("/mine", undefined, member.accessToken);
      await asAdmin("/user/update", { id: userId, status: 0 });
      await request("/mine", undefined, member.accessToken, 401);
      await request("/refresh-token", { refreshToken: member.refreshToken }, undefined, 401);
      await asAdmin("/user/update", { id: userId, status: 1 });
      await request("/mine", undefined, member.accessToken);
      await request(
        "/role/save-api-permissions",
        { id: roleId, apiPermissionIds: grants },
        member.accessToken,
        403
      );
    });

    await t.test(
      "non-admin cannot mutate administrator through single or batch endpoints",
      async () => {
        for (const [path, body] of [
          ["/user/update", { id: adminId, remark: "forbidden" }],
          ["/user/delete", { id: adminId }],
          ["/user/batch-delete", { ids: [userId, adminId] }],
          ["/user/reset-password", { id: adminId, password: replacement }]
        ] as const) {
          await request(path, body, member.accessToken, 403);
        }
        await request("/mine", undefined, member.accessToken);
        assert.equal((await asAdmin("/mine")).id, adminId);
      }
    );

    await t.test(
      "menu hierarchy, role homepage and dynamic routes preserve reachability",
      async () => {
        menuId = (
          await asAdmin("/menu/create", {
            title: `Business ${suffix}`,
            name: `Business${suffix}`,
            path: `/business-${suffix}`,
            component: "Layout",
            menuType: 0
          })
        ).id;
        childId = (
          await asAdmin("/menu/create", {
            parentId: menuId,
            title: "Business page",
            name: `BusinessChild${suffix}`,
            path: `/business-${suffix}/page`,
            component: "welcome/index",
            menuType: 0
          })
        ).id;
        await request("/menu/update", { id: menuId, parentId: childId }, admin.accessToken, 400);
        await request(
          "/role/save-menu",
          { id: roleId, menuIds: [childId], homePageId: childId },
          member.accessToken,
          403
        );
        await asAdmin("/role/save-menu", {
          id: roleId,
          menuIds: [menuId, childId, childId],
          homePageId: childId
        });
        const assigned = await asAdmin("/role-menu-ids", { id: roleId });
        assert.deepEqual(assigned.menuIds.toSorted(), [menuId, childId].toSorted());
        assert.equal(assigned.homePageId, childId);
        const routes = (await request("/get-async-routes", undefined, member.accessToken)).data;
        assert.ok(routes.some((row: { path: string }) => row.path === `/business-${suffix}`));
        assert.ok(JSON.stringify(routes).includes(`/business-${suffix}/page`));
        await request("/menu/delete", { id: menuId }, admin.accessToken, 400);
        await request("/menu/update", { id: childId, status: 0 }, admin.accessToken, 400);
        await asAdmin("/menu/update", { id: childId, title: "Updated business page" });
        const menus: Row[] = await asAdmin("/menu", {});
        assert.equal(menus.find(row => row.id === childId)?.title, "Updated business page");
      }
    );

    await t.test(
      "API catalog supports create/update and protects assigned endpoint identity",
      async () => {
        await request(
          "/role-api-permissions/create",
          {
            code: `forbidden.${suffix}`,
            name: "Forbidden permission",
            module: "integration",
            method: "GET",
            path: `/forbidden-${suffix}`
          },
          member.accessToken,
          403
        );
        const created = await asAdmin("/role-api-permissions/create", {
          code: `business.${suffix}`,
          name: "Integration permission",
          module: "integration",
          method: "GET",
          path: `/integration-${suffix}`
        });
        await asAdmin("/role-api-permissions/update", {
          id: created.id,
          name: "Updated permission"
        });
        const catalog: Row[] = await asAdmin("/role-api-permissions");
        assert.equal(catalog.find(row => row.id === created.id)?.name, "Updated permission");
        await setGrants([...grants, created.id]);
        await request(
          "/role-api-permissions/update",
          { id: created.id, path: `/integration-${suffix}-changed` },
          admin.accessToken,
          400
        );
        await setGrants(grants);
        await asAdmin("/role-api-permissions/update", { id: created.id, status: 0 });
      }
    );

    await t.test(
      "own profile and password changes verify old password and revoke all sessions",
      async () => {
        await request("/mine/update", { email: "invalid" }, member.accessToken, 400);
        await request(
          "/mine/update",
          { email: `${suffix}@example.invalid`, remark: "own profile" },
          member.accessToken
        );
        const mine = (await request("/mine", undefined, member.accessToken)).data;
        assert.equal(mine.email, `${suffix}@example.invalid`);
        assert.equal(mine.remark, "own profile");
        assert.equal("password" in mine, false);
        const second = await signIn(username, password);
        await request(
          "/mine/reset-password",
          { currentPassword: "wrong-current-password", password: replacement },
          member.accessToken,
          400
        );
        await request("/mine", undefined, member.accessToken);
        await request(
          "/mine/reset-password",
          { currentPassword: password, password: replacement },
          member.accessToken
        );
        for (const session of [member, second]) {
          await request("/mine", undefined, session.accessToken, 401);
          await request("/refresh-token", { refreshToken: session.refreshToken }, undefined, 401);
        }
        await request("/login", { username, password }, undefined, 400);
        member = await signIn(username, replacement);
      }
    );

    await t.test(
      "online/login/audit APIs expose real activity with redacted credentials",
      async () => {
        assert.equal(
          await drainBackgroundTasks(),
          true,
          "audit tasks must finish before inspection"
        );
        const online: Page = await asAdmin("/online-logs", { username });
        assert.equal(online.total, 1);
        assert.equal(online.list[0].userId, userId);
        const logins: Page = await asAdmin("/login-logs", { username, status: 1 });
        assert.ok(logins.total >= 3);
        const audit: Page = await asAdmin("/system-logs", { module: "mine", pageSize: 200 });
        const passwordLog = audit.list.find(row => row.url === "/api/mine/reset-password");
        assert.ok(passwordLog, "password changes must create audit records");
        const detailEnvelope = await request(
          "/system-logs-detail",
          { id: passwordLog.id },
          admin.accessToken
        );
        const detail = detailEnvelope.data;
        assert.ok(typeof detail.traceId === "string" && detail.traceId.length > 0);
        assert.notEqual(
          detail.traceId,
          detailEnvelope.requestId,
          "stored trace identifies the original audited request"
        );
        assert.equal("requestHeaders" in detailEnvelope, false);
        const connection = await mysql.createConnection(resources.connection);
        try {
          await connection.query("DELETE FROM sys_system_log_details WHERE log_id = ?", [
            passwordLog.id
          ]);
          const missingDetail = await request(
            "/system-logs-detail",
            { id: passwordLog.id },
            admin.accessToken
          );
          assert.equal(
            missingDetail.data.traceId,
            "",
            "missing persisted detail cannot fabricate a trace ID"
          );
        } finally {
          await connection.end();
        }
        const serialized = JSON.stringify(detail);
        assert.ok(
          ![password, replacement, member.accessToken, admin.accessToken].some(secret =>
            serialized.includes(secret)
          ),
          "audit details must redact credentials"
        );
        assert.equal(
          Object.keys(detail.requestHeaders).some(key => key.toLowerCase() === "authorization"),
          false,
          "audit headers must omit authorization"
        );
        await asAdmin("/online-logs/force-offline", { id: online.list[0].id });
        await request("/mine", undefined, member.accessToken, 401);
        await request("/refresh-token", { refreshToken: member.refreshToken }, undefined, 401);
        assert.equal((await asAdmin("/online-logs", { username })).total, 0);
        await asAdmin("/system-logs/delete", { ids: [passwordLog.id] });
        await request("/system-logs-detail", { id: passwordLog.id }, admin.accessToken, 404);
        const loginId = logins.list[0].id;
        await asAdmin("/login-logs/delete", { ids: [loginId] });
        const remaining: Page = await asAdmin("/login-logs", {
          username,
          status: 1,
          pageSize: 200
        });
        assert.ok(remaining.list.every(row => row.id !== loginId));
      }
    );

    await t.test(
      "administrator password reset and logout prevent access and refresh reuse",
      async () => {
        member = await signIn(username, replacement);
        const resetPassword = `reset-${randomUUID()}`;
        await asAdmin("/user/reset-password", { id: userId, password: resetPassword });
        await request("/mine", undefined, member.accessToken, 401);
        await request("/refresh-token", { refreshToken: member.refreshToken }, undefined, 401);
        await request("/login", { username, password: replacement }, undefined, 400);
        member = await signIn(username, resetPassword);
        const refreshed = (await request("/refresh-token", { refreshToken: member.refreshToken }))
          .data;
        await request("/mine", undefined, refreshed.accessToken);
        await request("/logout", {}, refreshed.accessToken);
        await request("/mine", undefined, refreshed.accessToken, 401);
        await request("/refresh-token", { refreshToken: refreshed.refreshToken }, undefined, 401);
      }
    );

    await t.test("deletion removes users, role grants and descendant menus", async () => {
      await asAdmin("/user/delete", { id: userId });
      assert.equal((await asAdmin("/user", { username })).total, 0);
      await request("/user/delete", { id: userId }, admin.accessToken, 404);
      const extra = (
        await asAdmin("/user/create", {
          username: `batch-${suffix}`,
          password,
          email: `batch-${suffix}@example.invalid`,
          roleIds: [roleId]
        })
      ).id;
      await asAdmin("/user/batch-delete", { ids: [extra] });
      assert.equal((await asAdmin("/user", { username: `batch-${suffix}` })).total, 0);
      const connection = await mysql.createConnection(resources.connection);
      try {
        const orphan = (
          await asAdmin("/user/create", {
            username: `orphan-${suffix}`,
            password,
            email: `orphan-${suffix}@example.invalid`,
            roleIds: [roleId]
          })
        ).id;
        const affected = (
          await asAdmin("/user/create", {
            username: `affected-${suffix}`,
            password,
            email: `affected-${suffix}@example.invalid`,
            roleIds: [roleId]
          })
        ).id;
        await connection.query("DELETE FROM sys_user_roles WHERE user_id = ?", [orphan]);
        await asAdmin("/role/delete", { id: roleId });
        assert.deepEqual(
          await asAdmin("/list-role-ids", { userId: orphan }),
          [],
          "deleting an unrelated role must not grant permissions to an unassigned account"
        );
        assert.deepEqual(
          await asAdmin("/list-role-ids", { userId: affected }),
          [],
          "losing the deleted role must not implicitly grant a fallback role"
        );
      } finally {
        await connection.end();
      }
      await request("/role-menu-ids", { id: roleId }, admin.accessToken, 404);
      await request("/role-api-permission-ids", { id: roleId }, admin.accessToken, 404);
      await asAdmin("/menu/delete", { id: menuId });
      const menus: Row[] = await asAdmin("/menu", {});
      assert.ok(menus.every(row => row.id !== menuId && row.id !== childId));
    });
  } finally {
    // The runner owns the whole disposable database; do not clear shared fixtures or sessions.
    await drainBackgroundTasks();
    await closeRedisConnections();
    await closePool();
  }
});
