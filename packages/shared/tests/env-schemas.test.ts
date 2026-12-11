import assert from "node:assert/strict";
import test from "node:test";
import { databaseEnvSchema, openapiEnvSchema, serverEnvSchema } from "../src/env/index.ts";

const secret = "test-secret-with-at-least-32-characters";

test("geolocation requires an explicitly configured HTTPS provider", () => {
  const base = { BETTER_AUTH_SECRET: secret, ENABLE_IP_GEOLOCATION: "true" };
  for (const url of [
    "",
    "http://geo.example",
    "https://user:secret@geo.example",
    "https://geo.example/?secret=x"
  ]) {
    assert.equal(serverEnvSchema.safeParse({ ...base, IP_GEOLOCATION_URL: url }).success, false);
  }
  assert.equal(
    serverEnvSchema.parse({ ...base, IP_GEOLOCATION_URL: "https://geo.example" })
      .ENABLE_IP_GEOLOCATION,
    true
  );
});

test("configuration defaults and explicit valid values preserve service semantics", () => {
  const env = serverEnvSchema.parse({ BETTER_AUTH_SECRET: secret });
  assert.equal(env.PORT, 8080);
  assert.equal(env.DB_PORT, 3306);
  assert.equal(env.ACCESS_TOKEN_TTL_SECONDS, 86400);
  assert.equal(env.REFRESH_TOKEN_TTL_SECONDS, 604800);
  assert.equal(env.TRUST_PROXY, false);
  assert.equal(env.ENABLE_PUBLIC_REGISTRATION, false);
  assert.equal(env.ENABLE_IP_GEOLOCATION, false);
  assert.equal(env.ENABLE_REDIS_EXPIRATION_LISTENER, true);
  assert.deepEqual(env.CORS_ORIGINS, ["http://localhost:8848", "http://127.0.0.1:8848"]);
  const explicit = serverEnvSchema.parse({
    BETTER_AUTH_SECRET: secret,
    PORT: "65535",
    TRUST_PROXY: "true",
    ENABLE_REDIS_EXPIRATION_LISTENER: "false",
    ACCESS_TOKEN_TTL_SECONDS: "1",
    BETTER_AUTH_URL: "https://auth.example.com",
    REDIS_URL: "rediss://user:password@localhost:6379"
  });
  assert.equal(explicit.PORT, 65535);
  assert.equal(explicit.TRUST_PROXY, true);
  assert.equal(explicit.ENABLE_REDIS_EXPIRATION_LISTENER, false);
  assert.equal(explicit.ACCESS_TOKEN_TTL_SECONDS, 1);
});

test("ports reject out-of-range, fractional, empty, and malformed explicit values", () => {
  for (const value of ["0", "65536", "-1", "1.5", "", " ", "oops", "Infinity"]) {
    assert.equal(
      serverEnvSchema.safeParse({ BETTER_AUTH_SECRET: secret, PORT: value }).success,
      false
    );
    assert.equal(databaseEnvSchema.safeParse({ DB_PORT: value }).success, false);
    assert.equal(openapiEnvSchema.safeParse({ OPENAPI_PORT: value }).success, false);
  }
  assert.equal(databaseEnvSchema.parse({ DB_PORT: "1" }).DB_PORT, 1);
});

test("TTL and strict boolean inputs reject invalid configuration even in test mode", () => {
  for (const field of ["ACCESS_TOKEN_TTL_SECONDS", "REFRESH_TOKEN_TTL_SECONDS"]) {
    for (const value of ["0", "-1", "1.5", "", "NaN", "Infinity", "9007199254740992"]) {
      assert.equal(
        serverEnvSchema.safeParse({ NODE_ENV: "test", BETTER_AUTH_SECRET: secret, [field]: value })
          .success,
        false
      );
    }
  }
  for (const field of [
    "TRUST_PROXY",
    "ENABLE_REDIS_EXPIRATION_LISTENER",
    "ENABLE_PUBLIC_REGISTRATION",
    "ENABLE_IP_GEOLOCATION"
  ]) {
    for (const value of ["TRUE", "False", "1", "0", "", "yes"]) {
      assert.equal(
        serverEnvSchema.safeParse({ BETTER_AUTH_SECRET: secret, [field]: value }).success,
        false
      );
    }
  }
});

test("URLs, node environments and authentication secrets fail validation without throwing raw errors", () => {
  for (const input of [
    { NODE_ENV: "staging" },
    { REDIS_URL: "not-a-url" },
    { REDIS_URL: "https://localhost" },
    { BETTER_AUTH_URL: "broken" },
    { BETTER_AUTH_URL: "file:///tmp/auth" },
    { CORS_ORIGINS: "*" },
    { CORS_ORIGINS: "https://valid.example,broken" },
    { BETTER_AUTH_SECRET: "short" },
    { BETTER_AUTH_SECRET: " ".repeat(40) }
  ]) {
    assert.equal(
      serverEnvSchema.safeParse({ BETTER_AUTH_SECRET: secret, ...input }).success,
      false
    );
  }
  for (const NODE_ENV of ["development", "production", "test"]) {
    assert.equal(serverEnvSchema.safeParse({ NODE_ENV }).success, false);
  }
});

test("OpenAPI allowlist trims configured keys and preserves empty deny-all configuration", () => {
  assert.deepEqual(openapiEnvSchema.parse({}).OPENAPI_API_KEYS, []);
  assert.deepEqual(openapiEnvSchema.parse({ OPENAPI_API_KEYS: " , " }).OPENAPI_API_KEYS, []);
  assert.deepEqual(
    openapiEnvSchema.parse({ OPENAPI_API_KEYS: " first, second, " }).OPENAPI_API_KEYS,
    ["first", "second"]
  );
  assert.equal(openapiEnvSchema.parse({}).OPENAPI_PORT, 8081);
});
