export interface RedisConfig {
  url: string;
  password?: string;
  keyspaceEvents: string;
  expiredChannel: string;
  connectionHint: string;
}

export type RedisConfigInput = Partial<RedisConfig>;

export interface TokenTtlConfig {
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
}

export type TokenTtlConfigInput = Partial<TokenTtlConfig>;

const DEFAULT_REDIS_URL = 'redis://127.0.0.1:6379';
const DEFAULT_KEYSPACE_EVENTS = 'Ex';
const DEFAULT_CONNECTION_HINT =
  'Start Redis with `docker compose -f docker/docker-compose.yml up -d infra` or set REDIS_URL.';
const DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 24 * 60 * 60;
const DEFAULT_REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function hasEmbeddedRedisPassword(url: string): boolean {
  try {
    return Boolean(new URL(url).password);
  } catch {
    return false;
  }
}

export function sanitizeRedisUrlForLog(url: string): string {
  try {
    const parsed = new URL(url);
    if (parsed.password) {
      parsed.password = '***';
    }
    return parsed.toString();
  } catch {
    return url.replace(/:\/\/([^:@/]*):([^@/]+)@/, '://$1:***@');
  }
}

export function resolveRedisDatabaseIndex(url: string): number {
  try {
    const parsed = new URL(url);
    const dbSegment = parsed.pathname.replace(/^\/+/, '').split('/')[0];
    if (!dbSegment) return 0;
    const dbIndex = Number(dbSegment);
    return Number.isInteger(dbIndex) && dbIndex >= 0 ? dbIndex : 0;
  } catch {
    return 0;
  }
}

export function resolveRedisConfig(
  overrides: RedisConfigInput = {},
  env: NodeJS.ProcessEnv = process.env,
): RedisConfig {
  const url = overrides.url ?? (env.REDIS_URL || DEFAULT_REDIS_URL);
  const rawPassword = overrides.password ?? env.REDIS_PASSWORD;
  const password = rawPassword?.trim() || undefined;
  const isProduction = env.NODE_ENV === 'production';

  if (isProduction && !password && !hasEmbeddedRedisPassword(url)) {
    throw new Error(
      'REDIS_PASSWORD or an authenticated REDIS_URL is required in production',
    );
  }

  const dbIndex = resolveRedisDatabaseIndex(url);

  return {
    url,
    ...(password ? { password } : {}),
    keyspaceEvents: overrides.keyspaceEvents ?? DEFAULT_KEYSPACE_EVENTS,
    expiredChannel: overrides.expiredChannel ?? `__keyevent@${dbIndex}__:expired`,
    connectionHint: overrides.connectionHint ?? DEFAULT_CONNECTION_HINT,
  };
}

export function resolveTokenTtlConfig(
  overrides: TokenTtlConfigInput = {},
  env: NodeJS.ProcessEnv = process.env,
): TokenTtlConfig {
  return {
    accessTokenTtlSeconds:
      overrides.accessTokenTtlSeconds ??
      parsePositiveInt(env.ACCESS_TOKEN_TTL_SECONDS, DEFAULT_ACCESS_TOKEN_TTL_SECONDS),
    refreshTokenTtlSeconds:
      overrides.refreshTokenTtlSeconds ??
      parsePositiveInt(env.REFRESH_TOKEN_TTL_SECONDS, DEFAULT_REFRESH_TOKEN_TTL_SECONDS),
  };
}
