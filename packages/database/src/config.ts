export interface DatabaseConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  waitForConnections: boolean;
  connectionLimit: number;
  queueLimit: number;
  charset: string;
  logger: boolean;
}

export type DatabaseConfigInput = Partial<DatabaseConfig>;

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function parseNonNegativeInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

export function resolveDatabaseConfig(
  overrides: DatabaseConfigInput = {},
  env: NodeJS.ProcessEnv = process.env,
): DatabaseConfig {
  const isProduction = env.NODE_ENV === 'production';
  return {
    host: overrides.host ?? (env.DB_HOST || '127.0.0.1'),
    port: overrides.port ?? parsePositiveInt(env.DB_PORT, 3306),
    user: overrides.user ?? (env.DB_USER || 'root'),
    password: overrides.password ?? (env.DB_PASSWORD ?? 'root123'),
    database: overrides.database ?? (env.DB_NAME || 'pureadmin'),
    waitForConnections: overrides.waitForConnections ?? true,
    connectionLimit: overrides.connectionLimit ?? parsePositiveInt(env.DB_CONNECTION_LIMIT, 10),
    queueLimit: overrides.queueLimit ?? parseNonNegativeInt(env.DB_QUEUE_LIMIT, 0),
    charset: overrides.charset ?? (env.DB_CHARSET || 'utf8mb4'),
    logger: overrides.logger ?? (!isProduction && env.DB_LOG === 'true'),
  };
}
