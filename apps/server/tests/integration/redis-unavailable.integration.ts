import assert from "node:assert/strict";
import { createServer } from "node:net";
import { test } from "node:test";
import { integrationResources } from "./resources.ts";

/** A refused Redis connection must not be reported as a login rate limit. */
test("Redis unavailable rejects login checks with 503 rather than 429", async () => {
  integrationResources();
  const server = createServer();
  await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  process.env.REDIS_URL = `redis://127.0.0.1:${address.port}`;
  await new Promise<void>((resolve, reject) =>
    server.close(error => (error ? reject(error) : resolve()))
  );
  const { allowLoginAttempt, closeRedisConnections } =
    await import("../../src/service/redis.service.ts");
  try {
    await assert.rejects(allowLoginAttempt("test", "127.0.0.1"), (error: unknown) => {
      assert.equal((error as { status: number }).status, 503);
      return true;
    });
  } finally {
    await closeRedisConnections();
  }
});
