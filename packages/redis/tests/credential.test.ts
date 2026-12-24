import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCredentialKey,
  buildOnlineUserKey,
  createCredentialStore,
  createRateLimiter,
  createRedisClientManager,
  parseOnlineUserIdFromCredentialKey,
  parseOnlineUserIdFromOnlineKey,
  resolveRedisConfig,
  resolveRedisDatabaseIndex,
  resolveTokenTtlConfig,
  sanitizeRedisUrlForLog,
  type ExpiredKeyHandler,
  type RedisClientManager,
  type RedisClientType,
  type UserCredential,
} from '../dist/index.js';

function createMockRedisManager() {
  const store = new Map<string, string>();
  const sets = new Map<string, Set<string>>();
  const expirations = new Map<string, number>();
  let expiredHandler: ExpiredKeyHandler | null = null;

  const mockClient = {
    get: async (key: string) => store.get(key) ?? null,
    mGet: async (keys: string[]) => keys.map((key) => store.get(key) ?? null),
    exists: async (key: string) => (store.has(key) ? 1 : 0),
    sMembers: async (key: string) => [...(sets.get(key) ?? [])],
    incr: async (key: string) => {
      const next = Number(store.get(key) ?? '0') + 1;
      store.set(key, String(next));
      return next;
    },
    expire: async (key: string, seconds: number) => {
      expirations.set(key, seconds);
      return true;
    },
    del: async (keys: string | string[]) => {
      const list = Array.isArray(keys) ? keys : [keys];
      let removed = 0;
      for (const key of list) {
        if (store.delete(key) || sets.delete(key)) removed += 1;
      }
      return removed;
    },
    multi: () => {
      const ops: Array<() => void> = [];
      const chain = {
        set: (key: string, value: string, opts?: { EX?: number }) => {
          ops.push(() => {
            store.set(key, value);
            if (opts?.EX !== undefined) expirations.set(key, opts.EX);
          });
          return chain;
        },
        del: (keys: string | string[]) => {
          ops.push(() => {
            const list = Array.isArray(keys) ? keys : [keys];
            for (const key of list) {
              store.delete(key);
              sets.delete(key);
            }
          });
          return chain;
        },
        sAdd: (key: string, member: string) => {
          ops.push(() => {
            const set = sets.get(key) ?? new Set<string>();
            set.add(member);
            sets.set(key, set);
          });
          return chain;
        },
        sRem: (key: string, member: string) => {
          ops.push(() => {
            sets.get(key)?.delete(member);
          });
          return chain;
        },
        expire: (key: string, seconds: number) => {
          ops.push(() => {
            expirations.set(key, seconds);
          });
          return chain;
        },
        exec: async () => {
          for (const op of ops) op();
          return [];
        },
      };
      return chain;
    },
  } as unknown as RedisClientType;

  const manager: RedisClientManager = {
    getClient: async () => mockClient,
    configureKeyspaceEvents: async () => true,
    subscribeExpiredKeys: async (handler) => {
      expiredHandler = handler;
      return true;
    },
    close: async () => {},
  };

  return {
    store,
    expirations,
    manager,
    emitExpired: async (key: string) => {
      if (expiredHandler) {
        await expiredHandler(key);
      }
    },
  };
}

test('resolveRedisConfig resolves defaults, enforces password in production, and derives expired channel', () => {
  const defaultCfg = resolveRedisConfig({}, {});
  assert.equal(defaultCfg.url, 'redis://127.0.0.1:6379');
  assert.equal(defaultCfg.password, undefined);
  assert.equal(defaultCfg.expiredChannel, '__keyevent@0__:expired');

  const customCfg = resolveRedisConfig({}, { REDIS_URL: 'redis://127.0.0.1:6381/3' });
  assert.equal(customCfg.url, 'redis://127.0.0.1:6381/3');
  assert.equal(customCfg.expiredChannel, '__keyevent@3__:expired');
  assert.equal(resolveRedisDatabaseIndex('invalid-url'), 0);

  // Development allows unauthenticated Redis
  const devCfg = resolveRedisConfig({}, { NODE_ENV: 'development', REDIS_URL: 'redis://127.0.0.1:6381' });
  assert.equal(devCfg.password, undefined);

  // Production requires REDIS_PASSWORD or embedded URL password
  assert.throws(
    () => resolveRedisConfig({}, { NODE_ENV: 'production', REDIS_URL: 'redis://127.0.0.1:6379' }),
    /REDIS_PASSWORD/,
  );

  const prodWithEnvPass = resolveRedisConfig(
    {},
    { NODE_ENV: 'production', REDIS_URL: 'redis://127.0.0.1:6379', REDIS_PASSWORD: 'secret-password' },
  );
  assert.equal(prodWithEnvPass.password, 'secret-password');

  const prodWithUrlPass = resolveRedisConfig(
    {},
    { NODE_ENV: 'production', REDIS_URL: 'redis://:secret@127.0.0.1:6379/2' },
  );
  assert.equal(prodWithUrlPass.expiredChannel, '__keyevent@2__:expired');
  assert.equal(
    sanitizeRedisUrlForLog('redis://default:supersecret@127.0.0.1:6379/0'),
    'redis://default:***@127.0.0.1:6379/0',
  );
});

test('resolveTokenTtlConfig reads env and falls back safely', () => {
  assert.deepEqual(resolveTokenTtlConfig({}, {}), {
    accessTokenTtlSeconds: 86400,
    refreshTokenTtlSeconds: 604800,
  });

  assert.deepEqual(
    resolveTokenTtlConfig(
      {},
      { ACCESS_TOKEN_TTL_SECONDS: '3600', REFRESH_TOKEN_TTL_SECONDS: 'invalid' },
    ),
    {
      accessTokenTtlSeconds: 3600,
      refreshTokenTtlSeconds: 604800,
    },
  );
});

test('parseOnlineUserIdFromCredentialKey extracts online user id for credential and online keys', () => {
  const key = buildCredentialKey(42, 'sample-token');
  assert.equal(parseOnlineUserIdFromCredentialKey(key), 42);
  assert.equal(parseOnlineUserIdFromCredentialKey(buildOnlineUserKey(77)), 77);
  assert.equal(parseOnlineUserIdFromCredentialKey('auth:token:abc'), null);
  assert.equal(
    parseOnlineUserIdFromCredentialKey(buildCredentialKey(99, 'sample', 'custom'), 'custom'),
    99,
  );
  assert.equal(parseOnlineUserIdFromOnlineKey(key), null);
  assert.equal(parseOnlineUserIdFromOnlineKey(buildOnlineUserKey(77)), 77);
  assert.equal(
    parseOnlineUserIdFromOnlineKey(buildOnlineUserKey(88, 'custom'), 'custom'),
    88,
  );
});

test('createRedisClientManager reconnects after drop and cleans up failed subscriber', async () => {
  let created = 0;
  let quitCalls = 0;
  let shouldFailSubscribe = true;
  let subscribedCallback: ((key: string) => Promise<void> | void) | null = null;

  const makeFakeClient = () => {
    const fake = {
      isOpen: false,
      on: () => fake,
      connect: async () => {
        fake.isOpen = true;
        return fake;
      },
      quit: async () => {
        quitCalls += 1;
        fake.isOpen = false;
      },
      destroy: () => {
        fake.isOpen = false;
      },
      configSet: async () => 'OK',
      duplicate: () => makeFakeClient(),
      subscribe: async (_channel: string, cb: (key: string) => Promise<void> | void) => {
        if (shouldFailSubscribe) {
          throw new Error('subscribe failed');
        }
        subscribedCallback = cb;
      },
    };
    return fake as unknown as RedisClientType;
  };

  const manager = createRedisClientManager({
    url: 'redis://127.0.0.1:6379/1',
    clientFactory: () => {
      created += 1;
      return makeFakeClient();
    },
  });

  const c1 = await manager.getClient();
  const c2 = await manager.getClient();
  assert.equal(c1, c2);
  assert.equal(created, 1);

  (c1 as unknown as { isOpen: boolean }).isOpen = false;
  const c3 = await manager.getClient();
  assert.notEqual(c3, c1);
  assert.equal(created, 2);

  const firstSubscribe = await manager.subscribeExpiredKeys(() => {});
  assert.equal(firstSubscribe, false);
  assert.equal(quitCalls, 1);

  shouldFailSubscribe = false;
  const received: string[] = [];
  const secondSubscribe = await manager.subscribeExpiredKeys((key) => {
    received.push(key);
  });
  assert.equal(secondSubscribe, true);
  assert.ok(subscribedCallback);
  await subscribedCallback('auth:credential:7:hash');
  assert.deepEqual(received, ['auth:credential:7:hash']);

  await manager.close();
  assert.equal(quitCalls, 3);
});

test('createCredentialStore stores, looks up, replaces, removes credentials and notifies expirations', async () => {
  const { manager, emitExpired } = createMockRedisManager();
  const credentialStore = createCredentialStore({
    manager,
    accessTokenTtlSeconds: 600,
    refreshTokenTtlSeconds: 3600,
  });

  const first: UserCredential = {
    userId: 1,
    username: 'admin',
    onlineUserId: 101,
    accessToken: 'access-1',
    refreshToken: 'refresh-1',
  };
  const second: UserCredential = {
    userId: 1,
    username: 'admin',
    onlineUserId: 101,
    accessToken: 'access-2',
    refreshToken: 'refresh-2',
  };

  assert.equal(await credentialStore.storeUserCredential(first), true);
  assert.equal(await credentialStore.isAccessTokenOnline(first.accessToken), true);
  assert.equal(await credentialStore.getOnlineUserIdByAccessToken(first.accessToken), 101);
  assert.deepEqual(await credentialStore.getUserCredentialByOnlineUserId(101), first);
  assert.deepEqual(
    await credentialStore.getUserCredentialByRefreshToken(first.refreshToken),
    first,
  );

  assert.equal(await credentialStore.replaceUserCredential(first, second), true);
  assert.equal(await credentialStore.isAccessTokenOnline(first.accessToken), false);
  assert.equal(await credentialStore.getOnlineUserIdByAccessToken(first.accessToken), null);
  assert.equal(await credentialStore.isAccessTokenOnline(second.accessToken), true);
  assert.equal(await credentialStore.getOnlineUserIdByAccessToken(second.accessToken), 101);
  assert.deepEqual(await credentialStore.getUserCredentialByOnlineUserId(101), second);
  assert.equal(await credentialStore.getUserCredentialByRefreshToken(first.refreshToken), null);
  assert.deepEqual(
    await credentialStore.getUserCredentialByRefreshToken(second.refreshToken),
    second,
  );

  const expiredIds: number[] = [];
  await credentialStore.startCredentialExpirationListener((onlineUserId) => {
    expiredIds.push(onlineUserId);
  });
  await emitExpired('auth:token:ignored');
  // Access-token credential expiry transitions the session to idle while refresh session lives
  await emitExpired(buildCredentialKey(101, second.accessToken));
  assert.deepEqual(expiredIds, []);
  // Online index expiry (refresh window end) removes the online user record
  await emitExpired(buildOnlineUserKey(101));
  assert.deepEqual(expiredIds, [101]);

  assert.equal(await credentialStore.removeUserCredentialByOnlineUserId(101), true);
  assert.equal(await credentialStore.isAccessTokenOnline(second.accessToken), false);
  assert.equal(await credentialStore.getUserCredentialByOnlineUserId(101), null);
  assert.equal(await credentialStore.getUserCredentialByRefreshToken(second.refreshToken), null);
});

test('createCredentialStore tracks multi-device sets, verifies active online ids, and records revocation reasons', async () => {
  const { manager, store } = createMockRedisManager();
  const credentialStore = createCredentialStore({
    manager,
    accessTokenTtlSeconds: 600,
    refreshTokenTtlSeconds: 3600,
  });

  const devA: UserCredential = {
    userId: 5,
    username: 'alice',
    onlineUserId: 201,
    sessionId: 'sess-a',
    accessToken: 'access-a',
    refreshToken: 'refresh-a',
  };
  const devB: UserCredential = {
    userId: 5,
    username: 'alice',
    onlineUserId: 202,
    sessionId: 'sess-b',
    accessToken: 'access-b',
    refreshToken: 'refresh-b',
  };

  assert.equal(await credentialStore.storeUserCredential(devA), true);
  assert.equal(await credentialStore.storeUserCredential(devB), true);
  assert.deepEqual(
    (await credentialStore.getUserOnlineUserIds(5)).sort((a, b) => a - b),
    [201, 202],
  );

  // Both devices active
  const bothStates = await credentialStore.getOnlineSessionStates([201, 202, 999]);
  assert.deepEqual(
    [...(bothStates?.entries() ?? [])].sort((a, b) => a[0] - b[0]),
    [
      [201, 'active'],
      [202, 'active'],
    ],
  );
  const activeBoth = await credentialStore.getActiveOnlineUserIds([201, 202, 999]);
  assert.deepEqual([...(activeBoth ?? [])].sort((a, b) => a - b), [201, 202]);

  // Simulate devA access credential expiring while refresh token still lives:
  // devA remains visible & kickable as 'idle' until refresh token also expires
  store.delete(buildCredentialKey(201, devA.accessToken));
  const idleStates = await credentialStore.getOnlineSessionStates([201, 202]);
  assert.deepEqual(
    [...(idleStates?.entries() ?? [])].sort((a, b) => a[0] - b[0]),
    [
      [201, 'idle'],
      [202, 'active'],
    ],
  );
  const activeWhileRefreshLives = await credentialStore.getActiveOnlineUserIds([201, 202]);
  assert.deepEqual([...(activeWhileRefreshLives ?? [])].sort((a, b) => a - b), [201, 202]);
  // Refresh token and online lookup still work so returning users can refresh cleanly or be revoked
  assert.deepEqual(await credentialStore.getUserCredentialByRefreshToken(devA.refreshToken), devA);
  assert.deepEqual(await credentialStore.getUserCredentialByOnlineUserId(201), devA);
  // Once refresh token also expires, devA is no longer active or refreshable
  const devAOnlinePayload = JSON.parse(store.get(buildOnlineUserKey(201))!);
  store.delete(devAOnlinePayload.refreshTokenKey);
  const statesAfterFullExpiry = await credentialStore.getOnlineSessionStates([201, 202]);
  assert.deepEqual([...(statesAfterFullExpiry?.entries() ?? [])], [[202, 'active']]);
  const activeAfterFullExpiry = await credentialStore.getActiveOnlineUserIds([201, 202]);
  assert.deepEqual([...(activeAfterFullExpiry ?? [])], [202]);
  assert.equal(await credentialStore.getUserCredentialByRefreshToken(devA.refreshToken), null);

  // Replace devA with a new onlineUserId (e.g. restored row on token refresh) cleans old online key
  const devARefreshed: UserCredential = {
    ...devA,
    onlineUserId: 203,
    accessToken: 'access-a2',
    refreshToken: 'refresh-a2',
  };
  assert.equal(await credentialStore.replaceUserCredential(devA, devARefreshed), true);
  assert.equal(store.has(buildOnlineUserKey(201)), false);
  assert.deepEqual(
    (await credentialStore.getUserOnlineUserIds(5)).sort((a, b) => a - b),
    [202, 203],
  );

  // Kick devB with reason "replaced" revokes both access and refresh tokens and records reason
  assert.equal(
    await credentialStore.removeUserCredentialByOnlineUserId(202, { reason: 'replaced' }),
    true,
  );
  assert.equal(await credentialStore.isAccessTokenOnline(devB.accessToken), false);
  assert.equal(await credentialStore.getUserCredentialByRefreshToken(devB.refreshToken), null);
  assert.equal(await credentialStore.getRevokedTokenReason(devB.accessToken), 'replaced');
  assert.equal(await credentialStore.getRevokedTokenReason(devB.refreshToken), 'replaced');
  assert.deepEqual(await credentialStore.getUserOnlineUserIds(5), [203]);

  // Kick devARefreshed with reason "forced_offline"
  assert.equal(
    await credentialStore.removeUserCredentialByOnlineUserId(203, { reason: 'forced_offline' }),
    true,
  );
  assert.equal(await credentialStore.getRevokedTokenReason(devARefreshed.accessToken), 'forced_offline');
  assert.deepEqual(await credentialStore.getUserOnlineUserIds(5), []);

  // When Redis is unreachable, getActiveOnlineUserIds returns null so callers can fall back safely
  const brokenStore = createCredentialStore({
    manager: {
      getClient: async () => {
        throw new Error('redis down');
      },
      configureKeyspaceEvents: async () => false,
      subscribeExpiredKeys: async () => false,
      close: async () => {},
    },
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    assert.equal(await brokenStore.getActiveOnlineUserIds([201]), null);
  } finally {
    console.error = originalError;
  }
});

test('createRateLimiter enforces window limits and falls back to local rate limiting on Redis error', async () => {
  const { manager, expirations } = createMockRedisManager();
  const limiter = createRateLimiter({ manager });

  assert.deepEqual(await limiter.checkRateLimit('login', '127.0.0.1:admin', 2, 300), {
    allowed: true,
    remaining: 1,
  });
  assert.equal([...expirations.values()][0], 300);

  assert.deepEqual(await limiter.checkRateLimit('login', '127.0.0.1:admin', 2, 300), {
    allowed: true,
    remaining: 0,
  });

  assert.deepEqual(await limiter.checkRateLimit('login', '127.0.0.1:admin', 2, 300), {
    allowed: false,
    remaining: 0,
  });

  const brokenLimiter = createRateLimiter({
    manager: {
      getClient: async () => {
        throw new Error('redis down');
      },
      configureKeyspaceEvents: async () => false,
      subscribeExpiredKeys: async () => false,
      close: async () => {},
    },
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    assert.deepEqual(await brokenLimiter.checkRateLimit('login', '127.0.0.1:admin', 2, 60), {
      allowed: true,
      remaining: 1,
    });
    assert.deepEqual(await brokenLimiter.checkRateLimit('login', '127.0.0.1:admin', 2, 60), {
      allowed: true,
      remaining: 0,
    });
    assert.deepEqual(await brokenLimiter.checkRateLimit('login', '127.0.0.1:admin', 2, 60), {
      allowed: false,
      remaining: 0,
    });
  } finally {
    console.error = originalError;
  }
});
