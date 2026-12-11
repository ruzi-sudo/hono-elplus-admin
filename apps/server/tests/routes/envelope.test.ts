import assert from "node:assert/strict";
import test from "node:test";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { timeout } from "hono/timeout";
import { HTTPException } from "hono/http-exception";
import { requestContextMiddleware } from "../../src/middlewares/request-context";
import { errorHandler } from "../../src/middlewares/error";
import { ApiException } from "../../src/common/exception";

test("Server health, 404 and 413 preserve language, request identity and envelope", async () => {
  Object.assign(process.env, {
    NODE_ENV: "test",
    BETTER_AUTH_SECRET: "envelope-test-only-not-runtime-secret-123456",
    DB_HOST: "127.0.0.1",
    DB_PORT: "1",
    DB_NAME: "envelope_test",
    DB_USER: "unused",
    DB_PASSWORD: "unused",
    REDIS_URL: "redis://127.0.0.1:1",
    ENABLE_REDIS_EXPIRATION_LISTENER: "false"
  });
  const { app } = await import("../../src/routes/app.route");
  try {
    for (const [language, expected] of [
      ["", "zh-CN"],
      ["en-US", "en"],
      ["en;q=0.2,zh-CN;q=0.8", "zh-CN"]
    ]) {
      for (const path of ["/api/health", "/api/missing", "/api/user"]) {
        const oversized = path === "/api/user";
        const response = await app.request(path, {
          method: oversized ? "POST" : "GET",
          headers: {
            "Accept-Language": language,
            "X-Request-Id": "envelope-test",
            ...(oversized ? { "Content-Length": "2097153" } : {})
          },
          ...(oversized ? { body: "x" } : {})
        });
        assert.equal(response.status, oversized ? 413 : path.endsWith("health") ? 200 : 404);
        assert.equal(response.headers.get("content-language"), expected);
        const body = await response.json();
        assert.equal(body.requestId, "envelope-test");
        assert.equal(typeof body.msg, "string");
        assert.ok(!("message" in body) && !("params" in body) && !("msgParams" in body));
        if (response.status !== 200) assert.equal(body.data, null);
      }
    }
  } finally {
    const { drainBackgroundTasks } = await import("../../src/service/background-tasks");
    await drainBackgroundTasks();
    const { closePool } = await import("@hono-elplus-admin/db");
    await closePool();
  }
});

test("Server timeout and unknown exceptions stay safe; Vary retains CORS Origin", async () => {
  const isolated = new Hono();
  isolated.use(requestContextMiddleware("test"));
  isolated.use(cors({ origin: ["https://client.example"] }));
  isolated.onError(errorHandler);
  isolated.get("/unknown", () => {
    throw new Error("password=private");
  });
  isolated.get("/protocol", () => {
    throw new HTTPException(401, { message: "private credential" });
  });
  isolated.get("/params", () => {
    throw new ApiException(11005, 400, {
      params: { min: 6, max: 72 }
    });
  });
  isolated.use("/slow", timeout(1));
  isolated.get("/slow", async c => {
    await new Promise(resolve => setTimeout(resolve, 5));
    return c.json({ late: true });
  });
  for (const [path, status, expectedCode] of [
    ["/unknown", 500, 500],
    ["/protocol", 401, 401],
    ["/slow", 504, 504],
    ["/params", 400, 11005]
  ] as const) {
    const response = await isolated.request(path, {
      headers: { "Accept-Language": "en-US", Origin: "https://client.example" }
    });
    assert.equal(response.status, status);
    const body = await response.json();
    assert.equal(body.code, expectedCode);
    assert.equal("messageKey" in body, false);
    assert.equal(body.data, null);
    assert.doesNotMatch(JSON.stringify(body), /private|password=/);
    assert.match(response.headers.get("vary") ?? "", /Origin/i);
    assert.match(response.headers.get("vary") ?? "", /Accept-Language/i);
    if (path === "/params") assert.deepEqual(body.msgParams, { min: 6, max: 72 });
  }
});
