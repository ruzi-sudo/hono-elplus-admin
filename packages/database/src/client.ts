import mysql from 'mysql2/promise';
import { drizzle, type MySql2Database } from 'drizzle-orm/mysql2';
import { resolveDatabaseConfig, type DatabaseConfig, type DatabaseConfigInput } from './config.js';

export type DatabasePool = mysql.Pool;
export type DatabaseInstance<TSchema extends Record<string, unknown> = Record<string, unknown>> =
  MySql2Database<TSchema>;

export interface DatabaseClientOptions<
  TSchema extends Record<string, unknown> = Record<string, unknown>,
> {
  schema?: TSchema;
  config?: DatabaseConfigInput;
  mode?: 'default' | 'planetscale';
  createPool?: (config: DatabaseConfig) => DatabasePool;
}

export interface DatabaseClient<
  TSchema extends Record<string, unknown> = Record<string, unknown>,
> {
  getPool: () => DatabasePool;
  getDb: () => Promise<DatabaseInstance<TSchema>>;
  closePool: () => Promise<void>;
}

export function createMysqlPool(config?: DatabaseConfigInput): DatabasePool {
  const resolved = resolveDatabaseConfig(config);
  return mysql.createPool({
    host: resolved.host,
    port: resolved.port,
    user: resolved.user,
    password: resolved.password,
    database: resolved.database,
    waitForConnections: resolved.waitForConnections,
    connectionLimit: resolved.connectionLimit,
    queueLimit: resolved.queueLimit,
    charset: resolved.charset,
  });
}

export function createDatabaseClient<
  TSchema extends Record<string, unknown> = Record<string, unknown>,
>(options: DatabaseClientOptions<TSchema> = {}): DatabaseClient<TSchema> {
  let pool: DatabasePool | null = null;
  let db: DatabaseInstance<TSchema> | null = null;
  const poolFactory = options.createPool ?? createMysqlPool;

  function getPool(): DatabasePool {
    if (!pool) {
      pool = poolFactory(resolveDatabaseConfig(options.config));
    }
    return pool;
  }

  async function getDb(): Promise<DatabaseInstance<TSchema>> {
    if (!db) {
      const activePool = getPool();
      db = options.schema
        ? drizzle(activePool, {
            schema: options.schema,
            mode: options.mode ?? 'default',
          })
        : (drizzle(activePool) as DatabaseInstance<TSchema>);
    }
    return db;
  }

  async function closePool(): Promise<void> {
    if (pool) {
      const currentPool = pool;
      pool = null;
      db = null;
      await currentPool.end();
    }
  }

  return {
    getPool,
    getDb,
    closePool,
  };
}

const defaultDatabaseClient = createDatabaseClient();

export const getPool = defaultDatabaseClient.getPool;
export const getDb = defaultDatabaseClient.getDb;
export const closePool = defaultDatabaseClient.closePool;
