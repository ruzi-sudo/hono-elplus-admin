import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import type mysql from "mysql2/promise";

/** Reject application resources before tests can write or restart dependencies. */
export function integrationResources() {
  const scope = process.env.INTEGRATION_RESOURCE_SCOPE;
  assert.match(scope ?? "", /^integration-[a-f0-9]{32}$/);
  assert.equal(process.env.NODE_ENV, "test");
  const mysqlContainer = `integration-mysql-${scope}`;
  const redisContainer = `integration-redis-${scope}`;
  const inspect = (container: string, port: string) => {
    const [resource] = JSON.parse(
      execFileSync("docker", ["inspect", container], { encoding: "utf8", timeout: 10000 })
    );
    assert.equal(resource.Config.Labels["opencode.scope"], scope);
    assert.ok(resource.Mounts.every((mount: { Type: string }) => mount.Type === "tmpfs"));
    const bindings = resource.NetworkSettings.Ports[port];
    assert.equal(bindings.length, 1);
    assert.equal(bindings[0].HostIp, "127.0.0.1");
    return bindings[0].HostPort as string;
  };
  assert.equal(process.env.INTEGRATION_MYSQL_CONTAINER, mysqlContainer);
  assert.equal(process.env.INTEGRATION_REDIS_CONTAINER, redisContainer);
  assert.equal(process.env.DB_HOST, "127.0.0.1");
  assert.equal(process.env.DB_USER, "root");
  assert.equal(process.env.DB_PASSWORD, "");
  assert.equal(process.env.DB_PORT, inspect(mysqlContainer, "3306/tcp"));
  assert.equal(process.env.INTEGRATION_MYSQL_PORT, process.env.DB_PORT);
  const redisUrl = `redis://127.0.0.1:${inspect(redisContainer, "6379/tcp")}`;
  assert.equal(process.env.INTEGRATION_REDIS_URL, redisUrl);
  assert.equal(process.env.REDIS_URL, redisUrl);
  const database = process.env.DB_NAME;
  assert.match(database ?? "", new RegExp(`^it_${scope!.slice(12)}_(baseline|migration)$`));
  return {
    mysqlContainer,
    redisContainer,
    database: database!,
    connection: {
      host: "127.0.0.1",
      port: Number(process.env.DB_PORT),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD,
      database
    } satisfies mysql.ConnectionOptions
  };
}
