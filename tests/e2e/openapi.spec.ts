import { expect, test } from "@playwright/test";

test("OpenAPI HTTP example: public endpoints, API key and session isolation", async ({
  request
}) => {
  const origin = process.env.E2E_OPENAPI_URL!;
  const key = process.env.E2E_OPENAPI_KEY!;
  const health = await request.get(`${origin}/v1/health`);
  expect(health.status()).toBe(200);
  expect((await health.json()).data).toMatchObject({ service: "openapi", status: "ok" });
  const docs = await request.get(`${origin}/docs/openapi.json`);
  expect(docs.status()).toBe(200);
  const spec = await docs.json();
  expect(spec.paths["/v1/ping"].get.security).toEqual([{ ApiKeyAuth: [] }]);
  expect(spec.components.securitySchemes.ApiKeyAuth).toMatchObject({
    type: "apiKey",
    in: "header",
    name: "X-API-Key"
  });

  for (const headers of [{}, { "X-API-Key": "invalid-example-key" }]) {
    const denied = await request.get(`${origin}/v1/ping`, { headers });
    expect(denied.status()).toBe(401);
    expect((await denied.json()).code).not.toBe(0);
  }
  for (const headers of [{ "X-API-Key": key }, { Authorization: `Bearer ${key}` }]) {
    const response = await request.get(`${origin}/v1/ping`, {
      headers: { ...headers, "X-Request-Id": "e2e-openapi", "Accept-Language": "en" }
    });
    expect(response.status()).toBe(200);
    expect(response.headers()["x-request-id"]).toBe("e2e-openapi");
    expect(response.headers()["content-language"]).toBe("en");
    expect(await response.json()).toMatchObject({
      code: 0,
      requestId: "e2e-openapi",
      data: { pong: true }
    });
  }

  const login = await request.post("/api/login", {
    data: { username: process.env.E2E_ADMIN_USERNAME!, password: process.env.E2E_ADMIN_PASSWORD! }
  });
  expect(login.status()).toBe(200);
  const session = await login.json();
  expect(session.code).toBe(0);
  const headers = { Authorization: `Bearer ${session.data.accessToken}` };
  try {
    const denied = await request.get(`${origin}/v1/ping`, { headers });
    expect(denied.status()).toBe(401);
    expect((await denied.json()).code).not.toBe(0);
  } finally {
    expect((await request.post("/api/logout", { headers })).status()).toBe(200);
  }
});
