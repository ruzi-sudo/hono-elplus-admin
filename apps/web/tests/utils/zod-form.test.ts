import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import {
  EmailSchema,
  PasswordSchema,
  RegisterBodySchema,
  UsernameSchema
} from "@hono-elplus-admin/shared/validation";
import { zodFormRule } from "../../src/utils/zod-form.ts";

function validate(schema: z.ZodTypeAny, value: unknown, message = "字段格式错误") {
  const rule = zodFormRule(schema, message);
  let error: string | undefined;
  let calls = 0;
  rule.validator!(
    { field: "test" },
    value,
    result => {
      calls++;
      error = result instanceof Error ? result.message : undefined;
    },
    {},
    {}
  );
  assert.equal(calls, 1);
  return error;
}

test("form adapter rejects invalid types and fields with supplied localized messages", () => {
  assert.equal(validate(UsernameSchema, "a"), "字段格式错误");
  assert.equal(validate(UsernameSchema, "a".repeat(65)), "字段格式错误");
  assert.equal(validate(UsernameSchema, null), "字段格式错误");
  assert.equal(validate(EmailSchema, "invalid"), "字段格式错误");
  assert.equal(validate(UsernameSchema, "admin"), undefined);
  assert.equal(validate(EmailSchema, "admin@example.com"), undefined);
});

test("password forms enforce character rules and the 72 UTF-8 byte write limit", () => {
  assert.equal(validate(PasswordSchema, ""), "字段格式错误");
  assert.equal(validate(PasswordSchema, "12345"), "字段格式错误");
  assert.equal(validate(PasswordSchema, "123456"), undefined);
  assert.equal(validate(PasswordSchema, "a".repeat(72)), undefined);
  assert.equal(validate(PasswordSchema, "a".repeat(73)), "字段格式错误");
  assert.equal(validate(PasswordSchema, "密".repeat(24)), undefined);
  assert.equal(validate(PasswordSchema, "密".repeat(25)), "字段格式错误");
  assert.equal(validate(PasswordSchema, "a".repeat(128)), "字段格式错误");
  assert.equal(validate(PasswordSchema, "a".repeat(129)), "字段格式错误");
});

test("confirmation evaluates the current password and translates Zod issues", () => {
  let password = "123456";
  const rule = zodFormRule(
    PasswordSchema.refine(value => value === password),
    issue => (issue.code === "custom" ? "密码不一致" : "密码长度不正确")
  );
  function check(value: string) {
    let message: string | undefined;
    rule.validator!(
      { field: "confirmPassword" },
      value,
      error => {
        message = error instanceof Error ? error.message : undefined;
      },
      {},
      {}
    );
    return message;
  }
  assert.equal(check("123456"), undefined);
  password = "abcdef";
  assert.equal(check("123456"), "密码不一致");
  assert.equal(check("abc"), "密码长度不正确");
  assert.equal(check("abcdef"), undefined);
  assert.equal(
    RegisterBodySchema.safeParse({
      username: "admin",
      email: "admin@example.com",
      password,
      confirmPassword: "123456"
    }).success,
    false
  );
});
