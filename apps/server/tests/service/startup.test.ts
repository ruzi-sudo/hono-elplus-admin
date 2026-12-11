import assert from "node:assert/strict";
import test from "node:test";

process.env.NODE_ENV = "test";
process.env.BETTER_AUTH_SECRET = "startup-test-secret-at-least-32-characters";
const { checkStartupDependencies } = await import("../../src/service/startup.service");

test("startup checks every required dependency and accepts successful probes", async () => {
  const checked: string[] = [];
  await checkStartupDependencies(
    ["MySQL", "Redis"].map(name => ({
      name,
      address: "127.0.0.1",
      run: async () => {
        checked.push(name);
      }
    }))
  );
  assert.deepEqual(checked.toSorted(), ["MySQL", "Redis"]);
});

test("startup reports all failures without exposing driver messages or credentials", async () => {
  await assert.rejects(
    checkStartupDependencies([
      {
        name: "MySQL",
        address: "127.0.0.1:3306",
        run: async () => {
          throw { code: "ER_ACCESS_DENIED_ERROR", message: "password=private" };
        }
      },
      {
        name: "Redis",
        address: "redis://127.0.0.1:6379",
        run: async () => {
          throw { cause: { code: "ECONNREFUSED", message: "private" } };
        }
      }
    ]),
    error => {
      assert.match((error as Error).message, /MySQL .*authentication failed/);
      assert.match((error as Error).message, /Redis .*connection refused/);
      assert.doesNotMatch((error as Error).message, /private|password/);
      return true;
    }
  );
});

test("startup bounds a stalled dependency probe", async () => {
  await assert.rejects(
    checkStartupDependencies(
      [{ name: "MySQL", address: "127.0.0.1", run: () => new Promise<void>(() => {}) }],
      10
    ),
    /connection timed out/
  );
});
