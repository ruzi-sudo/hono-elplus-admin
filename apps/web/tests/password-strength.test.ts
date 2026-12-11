import assert from "node:assert/strict";
import test from "node:test";
import { getPasswordStrength } from "../src/views/system/user/utils/password-strength.ts";

test("password strength recognizes empty input, common passwords and keyboard patterns", () => {
  assert.equal(getPasswordStrength(""), -1);
  for (const password of ["password", "123456", "qwerty", "P@ssword1"]) {
    assert.ok(getPasswordStrength(password) <= 1);
  }
  assert.equal(getPasswordStrength("9v!Q2m#L7z@R4x$T8n"), 4);
});
