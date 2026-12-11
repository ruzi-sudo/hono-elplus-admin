import assert from "node:assert/strict";
import { test } from "node:test";
import { parseStoredToken, parseStoredUser } from "../../src/utils/session-schema.ts";

test("token restoration rejects malformed JSON, types and non-finite expiration", () => {
  for (const value of [
    "{",
    "null",
    "[]",
    {},
    { accessToken: "a", refreshToken: "r", expires: "1" },
    { accessToken: "a", refreshToken: "r", expires: Infinity },
    { accessToken: "", refreshToken: "r", expires: 1 }
  ]) {
    assert.equal(parseStoredToken(value), undefined);
  }
  assert.deepEqual(parseStoredToken('{"accessToken":"a","refreshToken":"r","expires":0}'), {
    accessToken: "a",
    refreshToken: "r",
    expires: 0
  });
});

test("identity restoration preserves existing metadata and rejects malformed permissions", () => {
  const user = {
    username: "admin",
    roles: ["admin"],
    permissions: ["read"],
    apiPermissions: [],
    homePath: "/welcome",
    refreshToken: "r",
    expires: 1
  };
  assert.deepEqual(parseStoredUser(JSON.stringify(user)), user);
  assert.equal(parseStoredUser({ ...user, roles: "admin" }), undefined);
  assert.equal(parseStoredUser({ ...user, apiPermissions: [true] }), undefined);
  assert.equal(parseStoredUser("{"), undefined);
  assert.equal(parseStoredUser({ username: "admin", roles: ["admin"] }), undefined);
});
