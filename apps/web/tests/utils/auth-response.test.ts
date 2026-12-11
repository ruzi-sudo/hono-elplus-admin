import assert from "node:assert/strict";
import { test } from "node:test";
import { LoginDataSchema, RefreshDataSchema } from "@hono-elplus-admin/shared/validation";
import { parseAuthResponse } from "../../src/api/user/validation.ts";

const credentials = {
  accessToken: "test-access",
  refreshToken: "test-refresh",
  expires: "2026-12-09T10:00:00.000Z"
};

test("authentication response validates credentials and login permissions", () => {
  const data = {
    ...credentials,
    username: "admin",
    roles: ["admin"],
    permissions: [],
    apiPermissions: [],
    homePath: "/welcome"
  };
  assert.deepEqual(parseAuthResponse({ code: 0, msg: "ok", data }, LoginDataSchema).data, data);
  for (const invalid of [
    null,
    { code: 0 },
    { code: "0", msg: "ok", data },
    { code: 0, message: "ok", data },
    { code: 0, msg: "ok", data: { ...data, roles: "admin" } },
    { code: 0, msg: "ok", data: { ...data, expires: "tomorrow" } }
  ]) {
    assert.throws(
      () => parseAuthResponse(invalid, LoginDataSchema),
      /Invalid authentication response/
    );
  }
});

test("refresh response rejects malformed success without leaking tokens", () => {
  assert.deepEqual(
    parseAuthResponse({ code: 0, msg: "ok", data: credentials }, RefreshDataSchema).data,
    credentials
  );
  assert.throws(
    () =>
      parseAuthResponse(
        {
          code: 0,
          msg: "ok",
          data: {
            ...credentials,
            refreshToken: 123
          }
        },
        RefreshDataSchema
      ),
    error => error instanceof Error && error.message === "Invalid authentication response"
  );
});

test("business authentication errors retain their code and msg", () => {
  const failure = {
    code: 11001,
    msg: "Invalid credentials",
    data: null
  };
  assert.throws(
    () => parseAuthResponse(failure, LoginDataSchema),
    error => typeof error === "object" && error !== null && "code" in error && error.code === 11001
  );
});
