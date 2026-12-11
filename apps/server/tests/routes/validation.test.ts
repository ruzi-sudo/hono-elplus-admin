import assert from "node:assert/strict";
import { test } from "node:test";
import { OpenAPIHono } from "@hono/zod-openapi";
import { z } from "zod";
import { validatorParamsHook } from "../../src/common/validator";
import { login, register } from "../../src/routes/auth/auth.routes";
import { createUser, updateUser } from "../../src/routes/user/user.routes";
import { createRole } from "../../src/routes/role/role.routes";
import { createMenu } from "../../src/routes/menu/menu.routes";
import { resetMinePassword } from "../../src/routes/dashboard/dashboard.routes";

test("actual route definitions reject invalid shared fields before reaching handlers", async () => {
  const app = new OpenAPIHono({ defaultHook: validatorParamsHook });
  let calls = 0;
  const accepted = {
    accessToken: "access",
    refreshToken: "refresh",
    expires: "2026-12-09T12:00:00.000Z"
  };
  app.openapi(login, c => {
    calls++;
    return c.json({
      code: 0,
      msg: "ok",
      data: {
        ...accepted,
        username: "a",
        roles: [],
        permissions: [],
        apiPermissions: [],
        homePath: ""
      }
    });
  });
  for (const route of [
    register,
    createUser,
    updateUser,
    createRole,
    createMenu,
    resetMinePassword
  ]) {
    app.openapi(route, c => {
      calls++;
      return c.json({ code: 0 });
    });
  }
  const registration = {
    username: "admin",
    email: "a@example.com",
    password: "123456",
    confirmPassword: "654321"
  };
  for (const [path, body] of [
    ["/register", registration],
    ["/user/create", { ...registration, email: "invalid" }],
    ["/user/update", { id: 1, email: "invalid" }],
    ["/role/create", { name: "Role", code: "role", status: 2 }],
    ["/menu/create", { title: "" }],
    ["/mine/reset-password", { currentPassword: "x", password: "12345" }]
  ] as const) {
    const response = await app.request(path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    assert.equal(response.status, 400, path);
    assert.equal((await response.json()).code, 10001);
  }
  assert.equal(calls, 0);
  const response = await app.request("/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: "admin", password: "valid-password" })
  });
  assert.equal(response.status, 200);
  assert.equal(calls, 1);
  const document = app.getOpenAPI31Document({
    openapi: "3.1.0",
    info: { title: "Validation", version: "1" }
  });
  assert.ok(document.paths?.["/login"]?.post?.responses?.["200"]);
});

test("validator emits safe localized field errors without custom Zod messages", async () => {
  const app = new OpenAPIHono();
  app.post("/validate", c => {
    const result = z
      .object({ password: z.string().refine(() => false, "private raw password") })
      .safeParse({ password: "private" });
    return validatorParamsHook(result, c)!;
  });
  for (const [locale, msg] of [
    ["zh", "请求参数缺失或格式不正确"],
    ["en-US", "Missing or invalid request parameters"]
  ]) {
    const response = await app.request("/validate", {
      method: "POST",
      headers: { "Accept-Language": locale }
    });
    const body = await response.json();
    assert.equal(response.status, 400);
    assert.equal(body.data, null);
    assert.deepEqual(body.errors, [{ field: "password", code: "custom", msg }]);
    assert.doesNotMatch(JSON.stringify(body), /private raw|"message"|"params"/);
  }
});
