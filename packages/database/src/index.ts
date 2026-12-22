export {
  resolveDatabaseConfig,
  type DatabaseConfig,
  type DatabaseConfigInput,
} from './config.js';
export {
  createDatabaseClient,
  createMysqlPool,
  getPool,
  getDb,
  closePool,
  type DatabaseClient,
  type DatabaseClientOptions,
  type DatabaseInstance,
  type DatabasePool,
} from './client.js';
