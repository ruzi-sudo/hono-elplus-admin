import assert from "node:assert/strict";
import { test } from "node:test";
import {
  UsernameSchema,
  PasswordSchema,
  LoginBodySchema,
  RegisterBodySchema,
  CreateUserSchema,
  UpdateUserSchema,
  ResetMinePasswordSchema,
  CreateRoleSchema,
  CreateApiPermissionSchema,
  CreateMenuSchema,
  UpdateMenuSchema,
  LoginDataSchema,
  RefreshDataSchema
} from "../src/validation/index.ts";

test("new credentials fit bcrypt bytes while existing credentials remain verifiable", () => {
  for (const length of [2, 64]) assert.ok(UsernameSchema.safeParse("a".repeat(length)).success);
  for (const length of [0, 1, 65]) assert.ok(!UsernameSchema.safeParse("a".repeat(length)).success);
  for (const length of [6, 72]) assert.ok(PasswordSchema.safeParse("x".repeat(length)).success);
  for (const length of [0, 5, 73, 128, 129])
    assert.ok(!PasswordSchema.safeParse("x".repeat(length)).success);
  for (const [username, password, valid] of [
    ["ab", "123456", true],
    ["a".repeat(64), "x".repeat(72), true],
    ["a", "123456", false],
    ["a".repeat(65), "123456", false],
    ["admin", "", false],
    ["admin", "12345", false],
    ["admin", "x".repeat(129), false]
  ] as const) {
    assert.equal(
      LoginBodySchema.safeParse({ username, password }).success,
      UsernameSchema.safeParse(username).success && password.length > 0
    );
    assert.equal(
      RegisterBodySchema.safeParse({
        username,
        password,
        confirmPassword: password,
        email: "a@example.com"
      }).success,
      valid
    );
  }
  for (const length of [0, 1, 5, 6, 72, 73, 128, 129]) {
    const valid = length >= 6 && length <= 72;
    assert.equal(
      ResetMinePasswordSchema.safeParse({ currentPassword: "x".repeat(length), password: "123456" })
        .success,
      length > 0
    );
    assert.equal(
      ResetMinePasswordSchema.safeParse({ currentPassword: "123456", password: "x".repeat(length) })
        .success,
      valid
    );
  }
  for (const [password, valid] of [
    ["密".repeat(24), true],
    ["密".repeat(25), false],
    ["🔑".repeat(18), true],
    ["🔑".repeat(18) + "a", false],
    ["密".repeat(23) + "abc", true],
    ["密".repeat(23) + "abcd", false]
  ] as const) {
    assert.equal(PasswordSchema.safeParse(password).success, valid);
    assert.equal(
      CreateUserSchema.safeParse({ username: "ab", email: "a@example.com", password }).success,
      valid
    );
    assert.equal(
      RegisterBodySchema.safeParse({
        username: "ab",
        email: "a@example.com",
        password,
        confirmPassword: password
      }).success,
      valid
    );
    assert.equal(
      ResetMinePasswordSchema.safeParse({ currentPassword: "密".repeat(100), password }).success,
      valid
    );
    assert.ok(LoginBodySchema.safeParse({ username: "ab", password }).success);
  }
});

test("registration confirmation and user emails are checked before requests are accepted", () => {
  const body = {
    username: "admin",
    email: "a@example.com",
    password: "123456",
    confirmPassword: "123456"
  };
  assert.ok(RegisterBodySchema.safeParse(body).success);
  const result = RegisterBodySchema.safeParse({ ...body, confirmPassword: "654321" });
  assert.ok(!result.success);
  assert.deepEqual(result.error.issues[0].path, ["confirmPassword"]);
  assert.ok(!CreateUserSchema.safeParse({ ...body, email: "invalid" }).success);
  assert.ok(!UpdateUserSchema.safeParse({ id: 1, email: "invalid" }).success);
  assert.ok(UpdateUserSchema.safeParse({ id: 1, email: "a@example.com" }).success);
});

test("role, API permission and menu rules preserve existing coercion and update semantics", () => {
  assert.equal(CreateRoleSchema.parse({ name: "Admin", code: "admin", status: "1" }).status, 1);
  assert.ok(!CreateRoleSchema.safeParse({ name: "Admin", code: "admin", status: 2 }).success);
  const permission = { code: "read", name: "Read", module: "user", method: "GET", path: "/user" };
  assert.ok(CreateApiPermissionSchema.safeParse(permission).success);
  assert.ok(
    !CreateApiPermissionSchema.safeParse({ ...permission, module: "x".repeat(65) }).success
  );
  assert.equal(CreateMenuSchema.parse({ title: "Page" }).menuType, 0);
  assert.deepEqual(UpdateMenuSchema.parse({ id: "1", showLink: "0" }), { id: 1, showLink: 0 });
  assert.ok(!CreateMenuSchema.safeParse({ title: "" }).success);
});

test("authentication data accepts timezone ISO but rejects corrupt data and ambiguous timestamps", () => {
  const data = {
    accessToken: "access",
    refreshToken: "refresh",
    expires: "2026-12-09T12:34:56.000Z"
  };
  assert.ok(RefreshDataSchema.safeParse(data).success);
  for (const expires of ["2026-12-09T12:34:56Z", "2026-12-09T12:34:56+08:00"]) {
    assert.ok(RefreshDataSchema.safeParse({ ...data, expires }).success);
  }
  for (const expires of [
    "bad",
    "2026-02-30T12:34:56Z",
    "2026-12-09T12:34:56",
    "2026-12-09 12:34:56"
  ]) {
    assert.ok(!RefreshDataSchema.safeParse({ ...data, expires }).success);
  }
  const login = {
    ...data,
    username: "admin",
    roles: ["admin"],
    permissions: [],
    apiPermissions: [],
    homePath: ""
  };
  assert.ok(LoginDataSchema.safeParse(login).success);
  assert.ok(!LoginDataSchema.safeParse({ ...login, roles: "admin" }).success);
  assert.ok(!RefreshDataSchema.safeParse({ ...data, accessToken: "" }).success);
});
