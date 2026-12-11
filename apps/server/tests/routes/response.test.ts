import assert from "node:assert/strict";
import test from "node:test";
import { Hono } from "hono";
import { z } from "@hono/zod-openapi";
import { success } from "../../src/common/response.ts";
import { createSuccessSchema } from "../../src/common/schemas.ts";
import { requestContextMiddleware } from "../../src/middlewares/request-context.ts";

test("request context leaves native JSON unchanged and explicit success matches its schema", async () => {
  const app = new Hono();
  app.use("*", requestContextMiddleware("test"));
  app.get("/native", c => c.json({ code: 0, custom: true }, { status: 202 }));
  app.get("/success", c => c.json(success(c, { value: 7 })));
  const native = await app.request("/native");
  assert.equal(native.status, 202);
  assert.deepEqual(await native.json(), { code: 0, custom: true });
  const response = await app.request("/success", {
    headers: { "Accept-Language": "en", "X-Request-Id": "response-test" }
  });
  const body = await response.json();
  assert.equal(createSuccessSchema(z.object({ value: z.number() })).safeParse(body).success, true);
  assert.equal(body.requestId, "response-test");
  assert.equal(body.msg, "Success");
  assert.deepEqual(body.data, { value: 7 });
});
