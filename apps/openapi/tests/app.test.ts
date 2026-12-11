import assert from "node:assert/strict";
import test from "node:test";
import { openapiEnv } from "../src/env.ts";
import { createOpenApiApp } from "../src/app.ts";
import { HTTPException } from "hono/http-exception";

const originalCorsOrigins = openapiEnv.corsOrigins;

test("OpenAPI CORS allows configured origins and caches preflight", async () => {
  openapiEnv.corsOrigins = ["https://client.example"];
  try {
    const app = createOpenApiApp(() => ["test-key"]);
    const res = await app.request("/v1/ping", {
      method: "OPTIONS",
      headers: {
        Origin: "https://client.example",
        "Access-Control-Request-Method": "GET",
        "Access-Control-Request-Headers": "x-api-key,x-request-id"
      }
    });
    assert.equal(res.status, 204);
    assert.equal(res.headers.get("access-control-allow-origin"), "https://client.example");
    assert.equal(res.headers.get("access-control-max-age"), "600");
    assert.match(res.headers.get("access-control-allow-headers") ?? "", /x-api-key/i);
  } finally {
    openapiEnv.corsOrigins = originalCorsOrigins;
  }
});

test("OpenAPI errors negotiate language and keep the new envelope and CORS Vary", async () => {
  const app = createOpenApiApp(() => []);
  for (const [language, expected] of [
    ["", "en"],
    ["zh-CN", "zh-CN"],
    ["fr, en-US;q=0.5", "en"]
  ]) {
    for (const path of ["/missing", "/v1/ping"]) {
      const response = await app.request(path, {
        headers: { "Accept-Language": language, Origin: "https://client.example" }
      });
      const body = await response.json();
      assert.equal(response.headers.get("content-language"), expected);
      assert.match(response.headers.get("vary") ?? "", /Origin/i);
      assert.match(response.headers.get("vary") ?? "", /Accept-Language/i);
      assert.equal(body.data, null);
      assert.equal(typeof body.msg, "string");
      assert.equal(body.requestId, response.headers.get("x-request-id"));
      for (const key of ["message", "params", "msgParams", "ts", "traceId"])
        assert.ok(!(key in body));
    }
  }
});

test("oversized OpenAPI bodies use negotiated Chinese instead of fixed English", async () => {
  const app = createOpenApiApp();
  const response = await app.request("/v1/ping", {
    method: "POST",
    headers: { "Accept-Language": "zh-CN", "Content-Length": String(2 * 1024 * 1024 + 1) },
    body: "x"
  });
  assert.equal(response.status, 413);
  assert.equal(response.headers.get("content-language"), "zh-CN");
  const body = await response.json();
  assert.equal(body.msg, "请求体过大（上限 2MB）");
  assert.equal(body.code, 413);
  assert.equal("messageKey" in body, false);
  assert.equal(body.data, null);
});

test("OpenAPI protocol timeouts and unknown failures use safe localized errors", async () => {
  const app = createOpenApiApp();
  app.get("/test/failure", () => {
    throw new Error("private driver password");
  });
  app.get("/test/timeout", () => {
    throw new HTTPException(504, { message: "private upstream URL" });
  });
  for (const [path, status, msg] of [
    ["/test/failure", 500, "Internal server error"],
    ["/test/timeout", 504, "Request timed out; try again later"]
  ] as const) {
    const response = await app.request(path);
    assert.equal(response.status, status);
    const body = await response.json();
    assert.equal(body.msg, msg);
    assert.equal(body.data, null);
    assert.doesNotMatch(JSON.stringify(body), /private|password|upstream/);
  }
});

test("OpenAPI CORS rejects unconfigured origins", async () => {
  openapiEnv.corsOrigins = ["https://client.example"];
  try {
    const app = createOpenApiApp(() => ["test-key"]);
    const res = await app.request("/v1/ping", {
      method: "OPTIONS",
      headers: {
        Origin: "https://untrusted.example",
        "Access-Control-Request-Method": "GET"
      }
    });
    assert.equal(res.headers.get("access-control-allow-origin"), null);
  } finally {
    openapiEnv.corsOrigins = originalCorsOrigins;
  }
});

test("GET /v1/health returns ok without auth", async () => {
  const app = createOpenApiApp(() => ["test-key"]);
  const res = await app.request("/v1/health");
  assert.equal(res.status, 200);
  const body = (await res.json()) as { code: number; data: { status: string } };
  assert.equal(body.code, 0);
  assert.equal(body.data.status, "ok");
});

test("GET /docs renders Scalar metadata on Hono 5", async () => {
  const app = createOpenApiApp(() => ["test-key"]);
  const res = await app.request("/docs");
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /Hono ElPlus OpenAPI/);
  assert.match(html, /X-API-Key/);
});

test("GET /v1/ping rejects missing or invalid API key", async () => {
  const app = createOpenApiApp(() => ["valid-key"]);
  const missing = await app.request("/v1/ping");
  assert.equal(missing.status, 401);

  const invalid = await app.request("/v1/ping", {
    headers: { "X-API-Key": "wrong-key" }
  });
  assert.equal(invalid.status, 401);
});

test("GET /v1/ping rejects every key when no keys are configured", async () => {
  const app = createOpenApiApp(() => []);
  const res = await app.request("/v1/ping", {
    headers: { "X-API-Key": "arbitrary-key" }
  });
  assert.equal(res.status, 401);
});

test("GET /v1/ping succeeds with valid API key", async () => {
  const app = createOpenApiApp(() => ["valid-key"]);
  const res = await app.request("/v1/ping", {
    headers: { "X-API-Key": "valid-key" }
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { code: number; data: { pong: boolean } };
  assert.equal(body.code, 0);
  assert.equal(body.data.pong, true);
});

test("X-Request-Id is generated or echoed on responses", async () => {
  const app = createOpenApiApp(() => ["valid-key"]);
  const generated = await app.request("/v1/health");
  assert.ok(generated.headers.get("x-request-id"));

  const echoed = await app.request("/v1/health", {
    headers: { "X-Request-Id": "req-custom-123" }
  });
  assert.equal(echoed.headers.get("x-request-id"), "req-custom-123");
});
