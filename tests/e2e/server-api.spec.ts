import { randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";

test("backend HTTP API example: authenticate, validate, CRUD and revoke", async ({ request }) => {
  const anonymous = await request.post("/api/role/create", { data: {} });
  expect(anonymous.status()).toBe(401);

  const login = await request.post("/api/login", {
    data: {
      username: process.env.E2E_ADMIN_USERNAME!,
      password: process.env.E2E_ADMIN_PASSWORD!
    }
  });
  expect(login.status()).toBe(200);
  const session = await login.json();
  expect(session.code).toBe(0);
  // Presence checks keep credentials out of assertion failure output.
  expect(Boolean(session.data.accessToken)).toBe(true);
  const headers = { Authorization: `Bearer ${session.data.accessToken}` };
  const code = `e2e-${randomUUID().slice(0, 8)}`;
  let roleId: number | undefined;
  try {
    await test.step("invalid input is rejected before writing", async () => {
      const invalid = await request.post("/api/role/create", { headers, data: {} });
      expect(invalid.status()).toBe(400);
      expect((await invalid.json()).code).not.toBe(0);
    });

    await test.step("create and update a role, then read persisted data", async () => {
      const created = await request.post("/api/role/create", {
        headers,
        data: { name: "E2E example", code, status: 1 }
      });
      expect(created.status()).toBe(200);
      const body = await created.json();
      roleId = body.data.id;
      expect(body.code).toBe(0);
      expect(Number.isInteger(roleId)).toBe(true);
      const updated = await request.post("/api/role/update", {
        headers,
        data: { id: roleId, remark: "Updated by HTTP E2E" }
      });
      expect(updated.status()).toBe(200);
      expect((await updated.json()).code).toBe(0);
      const listed = await request.post("/api/role", { headers, data: { code } });
      expect(listed.status()).toBe(200);
      const result = await listed.json();
      expect(result.code).toBe(0);
      expect(result.data.total).toBe(1);
      expect(result.data.list[0]).toMatchObject({
        id: roleId,
        code,
        remark: "Updated by HTTP E2E"
      });
    });
  } finally {
    try {
      if (roleId !== undefined) {
        const deleted = await request.post("/api/role/delete", { headers, data: { id: roleId } });
        expect(deleted.status()).toBe(200);
        expect((await deleted.json()).code).toBe(0);
        const listed = await request.post("/api/role", { headers, data: { code } });
        expect(listed.status()).toBe(200);
        expect((await listed.json()).data.total).toBe(0);
      }
    } finally {
      const logout = await request.post("/api/logout", { headers });
      expect(logout.status()).toBe(200);
      expect((await logout.json()).code).toBe(0);
      const revoked = await request.get("/api/mine", { headers });
      expect(revoked.status()).toBe(401);
    }
  }
});
