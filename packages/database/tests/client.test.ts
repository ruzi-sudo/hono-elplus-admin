import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDatabaseClient,
  resolveDatabaseConfig,
  type DatabasePool,
} from '../dist/index.js';

test('resolveDatabaseConfig uses defaults when env is empty', () => {
  const config = resolveDatabaseConfig({}, {});
  assert.deepEqual(config, {
    host: '127.0.0.1',
    port: 3306,
    user: 'root',
    password: 'root123',
    database: 'pureadmin',
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0,
    charset: 'utf8mb4',
    logger: false,
  });
});

test('resolveDatabaseConfig parses env values, DB_LOG, and applies overrides', () => {
  const config = resolveDatabaseConfig(
    { host: 'db.internal', connectionLimit: 20 },
    {
      NODE_ENV: 'development',
      DB_HOST: 'localhost',
      DB_PORT: '3308',
      DB_USER: 'admin',
      DB_PASSWORD: 'secret',
      DB_NAME: 'hono_elplus_admin',
      DB_QUEUE_LIMIT: '5',
      DB_CHARSET: 'utf8mb4',
      DB_LOG: 'true',
    },
  );
  assert.deepEqual(config, {
    host: 'db.internal',
    port: 3308,
    user: 'admin',
    password: 'secret',
    database: 'hono_elplus_admin',
    waitForConnections: true,
    connectionLimit: 20,
    queueLimit: 5,
    charset: 'utf8mb4',
    logger: true,
  });

  const prodConfig = resolveDatabaseConfig(
    {},
    {
      NODE_ENV: 'production',
      DB_LOG: 'true',
    },
  );
  assert.equal(prodConfig.logger, false);
});

test('resolveDatabaseConfig falls back safely on invalid numeric env values', () => {
  const config = resolveDatabaseConfig(
    {},
    {
      DB_PORT: 'not-a-port',
      DB_CONNECTION_LIMIT: '-1',
      DB_QUEUE_LIMIT: '-5',
    },
  );
  assert.equal(config.port, 3306);
  assert.equal(config.connectionLimit, 10);
  assert.equal(config.queueLimit, 0);
  assert.equal(config.logger, false);
});

test('createDatabaseClient lazily creates, reuses, and closes pool cleanly', async () => {
  let createdCount = 0;
  let endedCount = 0;

  const client = createDatabaseClient({
    config: { host: '127.0.0.1', port: 3308, database: 'test_db' },
    logger: false,
    createPool: () => {
      createdCount += 1;
      return {
        end: async () => {
          endedCount += 1;
        },
      } as unknown as DatabasePool;
    },
  });

  assert.equal(createdCount, 0);

  const pool1 = client.getPool();
  const pool2 = client.getPool();
  assert.equal(pool1, pool2);
  assert.equal(createdCount, 1);

  const db1 = await client.getDb();
  const db2 = await client.getDb();
  assert.equal(db1, db2);
  assert.equal(createdCount, 1);

  await client.closePool();
  assert.equal(endedCount, 1);

  await client.closePool();
  assert.equal(endedCount, 1);

  const pool3 = client.getPool();
  assert.notEqual(pool3, pool1);
  assert.equal(createdCount, 2);
});
