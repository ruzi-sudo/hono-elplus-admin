import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { test } from "node:test";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);

function loadModule(path: string, mocks: Record<string, unknown> = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const output = compile(source);
  const exports: Record<string, any> = {};
  runInNewContext(output, {
    exports,
    require: name => mocks[name] ?? require(name),
    console,
    Error,
    Headers
  });
  return exports;
}

function compile(source: string): string {
  const names = [...source.matchAll(/^export (?:async )?(?:class|function|const) (\w+)/gm)].map(
    match => match[1]
  );
  const imports = source.replace(
    /^import\s+([\s\S]*?)\s+from\s+"([^"]+)";/gm,
    (_match, bindings, path) => {
      if (bindings.startsWith("type ")) return "";
      return `const ${bindings} = require(${JSON.stringify(path)});`;
    }
  );
  return (
    stripTypeScriptTypes(imports.replace(/^export /gm, "")) +
    `\nObject.assign(exports, { ${names.join(", ")} });`
  );
}

const exceptions = loadModule("../../src/common/exception.ts");

function authHarness(
  redis: Record<string, unknown>,
  auth: Record<string, unknown> = {},
  db?: unknown,
  options: { publicRegistration?: boolean } = {}
) {
  return loadModule("../../src/service/auth.service.ts", {
    "../common/exception": exceptions,
    "../auth": {
      getAuth: async () => ({ api: auth }),
      getAuthEmail: id => `user-${id}@auth.local`,
      PASSWORD_HASH_ROUNDS: 4
    },
    "@hono-elplus-admin/db": {
      getDb: () => {
        if (db) return db;
        throw new Error("database must not be accessed");
      }
    },
    "@hono-elplus-admin/db/schema": require("@hono-elplus-admin/db/schema"),
    "./background-tasks": {},
    "./redis.service": { ACCESS_TOKEN_TTL_SECONDS: 86400, ...redis },
    "../env": {
      env: {
        ENABLE_PUBLIC_REGISTRATION: options.publicRegistration ?? true,
        ENABLE_IP_GEOLOCATION: false
      }
    },
    "./ip.service": {},
    "./home-page": {}
  });
}

function registrationHarness(
  options: { missingRole?: boolean; insertError?: unknown; bindingError?: boolean } = {}
) {
  const state = { users: [] as unknown[], bindings: [] as unknown[], rolledBack: false };
  let inserts = 0;
  const tx = {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => ({
            for: async () => (options.missingRole ? [] : [{ id: 2 }])
          })
        })
      })
    }),
    insert: () => ({
      values: async (value: unknown) => {
        inserts++;
        if (inserts === 1) {
          if (options.insertError) throw options.insertError;
          state.users.push(value);
          return [{ insertId: 7 }];
        }
        if (options.bindingError) throw new Error("binding failed");
        state.bindings.push(value);
        return [];
      }
    })
  };
  const db = {
    transaction: async (callback: (value: unknown) => Promise<unknown>) => {
      try {
        return await callback(tx);
      } catch (error) {
        state.users = [];
        state.bindings = [];
        state.rolledBack = true;
        throw error;
      }
    }
  };
  return { auth: authHarness({}, {}, db, { publicRegistration: true }), state };
}

test("registration is rejected by default before database access", async () => {
  const auth = authHarness({}, {}, undefined, { publicRegistration: false });
  await assert.rejects(auth.register("new-user", "a@example.com", "123456", "123456"), {
    status: 403
  });
});

test("registration commits both user and default-role binding", async () => {
  const { auth, state } = registrationHarness();
  const result = await auth.register("new-user", "a@example.com", "123456", "123456");
  assert.equal(result.id, 7);
  assert.equal(state.users.length, 1);
  assert.equal(state.bindings.length, 1);
  assert.equal(state.rolledBack, false);
});

test("registration rejects a missing default role without leaving a user", async () => {
  const { auth, state } = registrationHarness({ missingRole: true });
  await assert.rejects(auth.register("new-user", "a@example.com", "123456", "123456"), {
    status: 503
  });
  assert.equal(state.users.length, 0);
  assert.equal(state.rolledBack, true);
});

test("registration rolls back user insertion when role binding fails", async () => {
  const { auth, state } = registrationHarness({ bindingError: true });
  await assert.rejects(auth.register("new-user", "a@example.com", "123456", "123456"), {
    status: 503
  });
  assert.equal(state.users.length, 0);
  assert.equal(state.rolledBack, true);
});

test("registration maps a raced driver unique constraint to a friendly conflict", async () => {
  const duplicate = Object.assign(new Error("private SQL"), { code: "ER_DUP_ENTRY" });
  const { auth, state } = registrationHarness({ insertError: duplicate });
  await assert.rejects(auth.register("new-user", "a@example.com", "123456", "123456"), {
    status: 409,
    code: 12001
  });
  assert.equal(state.users.length, 0);
});

test("registration recognizes Drizzle-wrapped unique errors", async () => {
  const duplicate = Object.assign(new Error("private SQL"), { code: "ER_DUP_ENTRY" });
  const { auth } = registrationHarness({
    insertError: new Error("query failed", { cause: duplicate })
  });
  await assert.rejects(auth.register("new-user", "a@example.com", "123456", "123456"), {
    status: 409,
    code: 12001
  });
});

test("registration rejects passwords that bcrypt would truncate before touching storage", async () => {
  const auth = authHarness({});
  await assert.rejects(
    auth.register("new-user", "a@example.com", "密".repeat(25), "密".repeat(25)),
    { status: 400, code: 11005 }
  );
});

test("legacy long-password login links the original hash without a signup or rehash", async () => {
  const bcrypt = require("bcryptjs");
  const password = "密".repeat(30);
  const hash = await bcrypt.hash(password, 4);
  const user = { id: 7, username: "legacy", password: hash, status: 1 };
  let selections = 0;
  const written: any[] = [];
  let signInPassword: string | undefined;
  const results = [[user], [], [], []];
  const db = {
    select: () => {
      const rows = results[selections++] ?? [];
      const query = {
        from: () => query,
        innerJoin: () => query,
        where: () => query,
        limit: async () => rows,
        orderBy: async () => rows
      };
      return query;
    },
    selectDistinct: () => ({
      from: () => ({
        innerJoin: () => {
          const query = { innerJoin: () => query, where: async () => [] };
          return query;
        }
      })
    }),
    transaction: async callback =>
      callback({
        insert: () => ({
          values: async value => {
            written.push(value);
          }
        })
      })
  };
  const auth = authHarness(
    { allowLoginAttempt: async () => true, clearLoginAttempts: async () => {} },
    {
      signUpEmail: () => {
        throw new Error("must not rehash a legacy password");
      },
      signInEmail: async ({ body }) => {
        signInPassword = body.password;
        assert.ok(await bcrypt.compare(body.password, written[1].password));
        return {}; // Stop before session persistence, which is covered by the auth integration suite.
      }
    },
    db
  );
  await assert.rejects(auth.login("legacy", password, new Request("http://localhost")), {
    status: 503
  });
  assert.equal(signInPassword, password);
  assert.equal(written[1].password, hash);
});

test("changing a password verifies the full legacy input and only applies byte policy to its replacement", async () => {
  const bcrypt = require("bcryptjs");
  const currentPassword = "密".repeat(30);
  const hash = await bcrypt.hash(currentPassword, 4);
  let selections = 0;
  const updates: any[] = [];
  const db = {
    transaction: async callback =>
      callback({
        select: () => {
          const rows = selections++ === 0 ? [{ id: 7, password: hash }] : [];
          const query = {
            from: () => query,
            where: () => query,
            limit: () => query,
            for: async () => rows,
            // Drizzle queries are awaitable before execution; preserve that driver contract in the mock.
            // oxlint-disable-next-line unicorn/no-thenable
            then: (resolve, reject) => Promise.resolve(rows).then(resolve, reject)
          };
          return query;
        },
        update: () => ({
          set: value => {
            updates.push(value);
            return { where: async () => {} };
          }
        })
      })
  };
  const auth = authHarness({}, {}, db);
  await auth.changeOwnPassword(7, currentPassword, "replacement");
  assert.ok(await bcrypt.compare("replacement", updates[0].password));
  await assert.rejects(auth.changeOwnPassword(7, currentPassword, "密".repeat(25)), {
    status: 400
  });
});

test("login rate limit is 429 rather than invalid parameters", async () => {
  const auth = authHarness({ allowLoginAttempt: async () => false });
  await assert.rejects(auth.login("test", "password", new Request("http://localhost")), {
    status: 429,
    code: 429
  });
});

test("refresh missing credential reports session expiry with 10002/401", async () => {
  const auth = authHarness({ getUserCredentialByRefreshToken: async () => null });
  await assert.rejects(auth.refreshToken("token", new Request("http://localhost")), {
    status: 401,
    code: 10002
  });
});

test("refresh dependency failure is 503 and never session expiry", async () => {
  const auth = authHarness({
    getUserCredentialByRefreshToken: async () => {
      throw new Error("secret redis url");
    }
  });
  await assert.rejects(auth.refreshToken("token", new Request("http://localhost")), error => {
    assert.equal(error.status, 503);
    assert.equal(error.code, 503);
    assert.ok(!error.message.includes("secret"));
    return true;
  });
});

test("refresh persistence failure is retryable", async () => {
  const auth = authHarness(
    {
      getUserCredentialByRefreshToken: async () => ({
        userId: 1,
        accessToken: "access",
        refreshToken: "token"
      }),
      replaceUserCredential: async () => false
    },
    { getSession: async () => ({ user: { legacyUserId: 1 } }) },
    { select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ status: 1 }] }) }) }) }
  );
  await assert.rejects(auth.refreshToken("token", new Request("http://localhost")), {
    status: 503,
    code: 503
  });
});

test("refresh validates the bound Better Auth session and returns a separately rotated token", async () => {
  const credential = {
    userId: 1,
    username: "user",
    onlineUserId: 2,
    accessToken: "access",
    refreshToken: "refresh"
  };
  let replacement: any;
  const auth = authHarness(
    {
      getUserCredentialByRefreshToken: async token => (token === "refresh" ? credential : null),
      replaceUserCredential: async (_old, next) => {
        replacement = next;
        return true;
      }
    },
    {
      getSession: async ({ headers }) => {
        assert.equal(headers.get("authorization"), "Bearer access");
        return { user: { legacyUserId: 1 } };
      }
    },
    { select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ status: 1 }] }) }) }) }
  );
  await assert.rejects(auth.refreshToken("access", new Request("http://localhost")), {
    status: 401
  });
  const result = await auth.refreshToken("refresh", new Request("http://localhost"));
  assert.equal(result.accessToken, "access");
  assert.match(result.refreshToken, /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(result.refreshToken, "refresh");
  assert.equal(replacement.refreshToken, result.refreshToken);
});

test("legacy equal credentials cannot refresh even with a stale Redis mapping", async () => {
  const auth = authHarness({
    getUserCredentialByRefreshToken: async () => ({
      userId: 1,
      accessToken: "token",
      refreshToken: "token"
    })
  });
  await assert.rejects(auth.refreshToken("token", new Request("http://localhost")), {
    status: 401
  });
});

test("error handler preserves requestId and hides internal credentials from logs and response", () => {
  const logs: string[] = [];
  const source = readFileSync(new URL("../../src/middlewares/error.ts", import.meta.url), "utf8");
  const output = compile(source);
  const exports: Record<string, any> = {};
  runInNewContext(output, {
    exports,
    require: name => (name === "../common/exception" ? exceptions : require(name)),
    console: { error: value => logs.push(value) }
  });
  const context = {
    get: () => "request-123",
    req: { method: "POST", path: "/api/refresh-token", header: () => undefined },
    json: (body, status) => ({ body, status })
  };
  const result = exports.errorHandler(new Error("mysql://secret-password"), context);
  assert.equal(result.status, 500);
  assert.equal(result.body.code, 500);
  assert.equal(result.body.requestId, "request-123");
  assert.ok(!JSON.stringify([result, logs]).includes("secret-password"));
  const unavailable = exports.errorHandler(new exceptions.ServiceUnavailableException(), context);
  assert.equal(unavailable.status, 503);
  assert.equal(unavailable.body.code, 503);
});
