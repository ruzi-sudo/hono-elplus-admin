import assert from "node:assert/strict";
import test from "node:test";
import { API_MESSAGES } from "../src/api/messages.ts";
import { BIZ_CODE } from "../src/api/types.ts";
import {
  apiEnvelope,
  apiLocale,
  apiMessage,
  apiFieldErrors,
  apiVary
} from "../src/api/response.ts";

test("language negotiation respects quality, regions, defaults and invalid tags", () => {
  for (const [header, fallback, expected] of [
    ["en-US;q=0.9,zh-CN;q=0.8", "zh", "en"],
    ["en;q=0,zh;q=0.5", "en", "zh"],
    ["fr,de", "en", "en"],
    ["en-;q=1,zh-CN;q=0.5", "en", "zh"],
    ["en;q=NaN,zh;q=2", "zh", "zh"],
    ["", "zh", "zh"]
  ] as const)
    assert.equal(apiLocale(header, fallback), expected);
});

test("all public catalog messages have both languages and interpolate safely", () => {
  for (const [code, pair] of Object.entries(API_MESSAGES)) {
    assert.equal(pair.length, 2);
    for (const locale of ["zh", "en"] as const) {
      const translated = apiMessage(Number(code), locale, { min: 6, max: 72 });
      assert.ok(translated.length);
      assert.doesNotMatch(translated, /\{\w+\}/);
    }
  }
  assert.equal(apiMessage(999999, "en"), "Internal server error");
  assert.equal(apiMessage(-1, "zh"), "服务器内部错误");
});

test("envelopes omit empty params and never expose error data", () => {
  const success = apiEnvelope(BIZ_CODE.OK, "id", "en", {}, { value: 3 });
  assert.deepEqual(success, {
    code: 0,
    msg: "Success",
    data: { value: 3 },
    requestId: "id"
  });
  const error = apiEnvelope(
    BIZ_CODE.AUTH_PASSWORD_LENGTH,
    "id",
    "en",
    { min: 6, max: 72 },
    { secret: "hidden" }
  );
  assert.equal(error.data, null);
  assert.deepEqual(error.msgParams, { min: 6, max: 72 });
  assert.ok(
    !("message" in error) &&
      !("messageKey" in error) &&
      !("params" in error) &&
      !("ts" in error) &&
      !("traceId" in error)
  );
});

test("field errors expose bounded safe paths and generic localized messages", () => {
  const issues = [
    { path: ["users", 0, "email"], code: "invalid_format", message: "private input" },
    { path: ["secret@example.com"], code: "custom" }
  ];
  const errors = apiFieldErrors(issues, "en");
  assert.deepEqual(errors[0], {
    field: "users.0.email",
    code: "invalid_format",
    msg: "Missing or invalid request parameters"
  });
  assert.equal(errors[1].field, "_");
  assert.doesNotMatch(JSON.stringify(errors), /private|secret/);
  assert.equal(apiFieldErrors(issues, "zh")[0].msg, "请求参数缺失或格式不正确");
  assert.equal(apiFieldErrors(Array(100).fill(issues[0]), "en").length, 50);
});

test("language Vary preserves CORS, existing dimensions and wildcard", () => {
  assert.equal(apiVary("Origin, Accept-Encoding"), "Origin, Accept-Encoding, Accept-Language");
  assert.equal(apiVary("Origin, accept-language"), "Origin, accept-language");
  assert.equal(apiVary("*"), "*");
});
