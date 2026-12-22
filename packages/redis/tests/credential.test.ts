import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCredentialKey,
  createCredentialStore,
  createRateLimiter,
  createRedisClientManager,
  parseOnlineUserIdFromCredentialKey,
  resolveRedisConfig,
  resolveRedisDatabaseIndex,
  resolveTokenTtlConfig,
  type ExpiredKeyHandler,
  type RedisClientManager,
  type RedisClientType,
  type UserCredential,
} from '../dist/index.js';

function createMockRedisManager() {
  const store = new Map<string, string>();
  const expirations = new Map<string, number>();
  let expiredHandler: ExpiredKeyHandler | null = null;

  const mockClient = {
    get: async (key: string) => store.get(key) ?? null,
    exists: async (key: string) => (store.has(key) ? 1 : 0),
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
        if (store.delete(key)) removed += 1;
      }
      return removed;
    },
    multi: () => {
      const ops: Array<() => void> = [];
      const chain = {
        set: (key: string, value: string) => {
          ops.push(() => {
            store.set(key, value);
          });
          return chain;
        },
        del: (key: string) => {
          ops.push(() => {
            store.delete(key);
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

test('resolveRedisConfig resolves defaults and derives expired channel from URL database index', () => {
  const defaultCfg = resolveRedisConfig({}, {});
  assert.equal(defaultCfg.url, 'redis://127.0.0.1:6379');
  assert.equal(defaultCfg.expiredChannel, '__keyevent@0__:expired');

  const customCfg = resolveRedisConfig({}, { REDIS_URL: 'redis://127.0.0.1:6381/3' });
  assert.equal(customCfg.url, 'redis://127.0.0.1:6381/3');
  assert.equal(customCfg.expiredChannel, '__keyevent@3__:expired');
  assert.equal(resolveRedisDatabaseIndex('invalid-url'), 0);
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

test('parseOnlineUserIdFromCredentialKey extracts online user id only for matching prefix', () => {
  const key = buildCredentialKey(42, 'sample-token');
  assert.equal(parseOnlineUserIdFromCredentialKey(key), 42);
  assert.equal(parseOnlineUserIdFromCredentialKey('auth:token:abc'), null);
  assert.equal(
    parseOnlineUserIdFromCredentialKey(buildCredentialKey(99, 'sample', 'custom'), 'custom'),
    99,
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
  await emitExpired(buildCredentialKey(101, second.accessToken));
  assert.deepEqual(expiredIds, [101]);

  assert.equal(await credentialStore.removeUserCredentialByOnlineUserId(101), true);
  assert.equal(await credentialStore.isAccessTokenOnline(second.accessToken), false);
  assert.equal(await credentialStore.getUserCredentialByOnlineUserId(101), null);
  assert.equal(await credentialStore.getUserCredentialByRefreshToken(second.refreshToken), null);
});

test('createRateLimiter enforces window limits and fails open on Redis error', async () => {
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
  assert.deepEqual(await brokenLimiter.checkRateLimit('login', '127.0.0.1:admin', 5, 60), {
    allowed: true,
    remaining: 5,
  });
});
