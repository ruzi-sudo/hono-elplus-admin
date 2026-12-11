import assert from "node:assert/strict";
import { test } from "node:test";
import { Hono } from "hono";
import { BIZ_CODE } from "@hono-elplus-admin/shared";
import { ApiException, ParamsException, ForbiddenException } from "../../src/common/exception";
import { requestContextMiddleware } from "../../src/middlewares/request-context";
import { errorHandler } from "../../src/middlewares/error";

test("explicit business codes survive exceptions and negotiate public messages", async () => {
  const app = new Hono();
  app.use(requestContextMiddleware("test"));
  app.onError(errorHandler);
  app.get("/role", () => {
    throw new ParamsException(BIZ_CODE.ROLE_PROTECTED);
  });
  app.get("/grant", () => {
    throw new ForbiddenException(BIZ_CODE.PERMISSION_BUILTIN_ROLE);
  });
  app.get("/unknown", () => {
    throw new ApiException(BIZ_CODE.BAD_REQUEST, 400, { message: "secret driver message" });
  });
  for (const [locale, expected] of [
    ["en", "Built-in roles cannot be modified"],
    ["zh", "系统内置角色不允许修改"]
  ]) {
    const response = await app.request("/role", { headers: { "Accept-Language": locale } });
    assert.equal(response.status, 400);
    const body = await response.json();
    assert.equal(body.code, BIZ_CODE.ROLE_PROTECTED);
    assert.equal(body.msg, expected);
    assert.equal(body.data, null);
    assert.ok(
      !("message" in body) &&
        !("messageKey" in body) &&
        !("params" in body) &&
        !("msgParams" in body)
    );
  }
  const forbidden = await app.request("/grant");
  assert.equal(forbidden.status, 403);
  assert.equal((await forbidden.json()).code, BIZ_CODE.PERMISSION_BUILTIN_ROLE);
  const unknown = await app.request("/unknown");
  const body = await unknown.json();
  assert.equal(body.code, BIZ_CODE.BAD_REQUEST);
  assert.ok(!JSON.stringify(body).includes("secret"));
});
