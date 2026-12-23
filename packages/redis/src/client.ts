import { createClient, type RedisClientType } from 'redis';
import {
  resolveRedisConfig,
  sanitizeRedisUrlForLog,
  type RedisConfigInput,
} from './config.js';

export type ExpiredKeyHandler = (key: string) => Promise<void> | void;

export interface RedisClientManagerOptions extends RedisConfigInput {
  clientFactory?: (options: { url: string; password?: string }) => RedisClientType;
}

export interface RedisClientManager {
  getClient: () => Promise<RedisClientType>;
  configureKeyspaceEvents: (events?: string) => Promise<boolean>;
  subscribeExpiredKeys: (onExpired: ExpiredKeyHandler) => Promise<boolean>;
  close: () => Promise<void>;
}

export function formatRedisError(err: unknown): string {
  if (err instanceof Error) return err.message;
  return String(err);
}

async function safelyCloseClient(target: RedisClientType | null): Promise<void> {
  if (!target?.isOpen) return;
  try {
    await target.quit();
  } catch {
    if (typeof target.destroy === 'function') {
      target.destroy();
    }
  }
}

export function createRedisClientManager(
  options: RedisClientManagerOptions = {},
): RedisClientManager {
  const { clientFactory, ...overrides } = options;
  const createRedis =
    clientFactory ??
    ((cfg: { url: string; password?: string }) =>
      createClient({
        url: cfg.url,
        ...(cfg.password ? { password: cfg.password } : {}),
      }) as RedisClientType);

  let client: RedisClientType | null = null;
  let subscriber: RedisClientType | null = null;
  let connectPromise: Promise<RedisClientType> | null = null;
  let subscriberStarted = false;
  let hasLoggedConnectionHint = false;

  function logConnectionHint(err: unknown): void {
    if (hasLoggedConnectionHint) return;
    hasLoggedConnectionHint = true;
    const config = resolveRedisConfig(overrides);
    console.error(
      `[Redis] Unable to connect to ${sanitizeRedisUrlForLog(config.url)}: ${formatRedisError(err)}. ${config.connectionHint}`,
    );
  }

  async function getClient(): Promise<RedisClientType> {
    if (client?.isOpen) return client;
    if (!connectPromise) {
      const config = resolveRedisConfig(overrides);
      const nextClient = createRedis({
        url: config.url,
        ...(config.password ? { password: config.password } : {}),
      });
      nextClient.on('error', (err) => {
        logConnectionHint(err);
      });
      client = nextClient;
      const pending = nextClient
        .connect()
        .then(() => {
          if (connectPromise === pending) {
            connectPromise = null;
          }
          return nextClient;
        })
        .catch((err) => {
          if (connectPromise === pending) {
            connectPromise = null;
          }
          if (client === nextClient) {
            client = null;
          }
          if (typeof nextClient.destroy === 'function') {
            try {
              nextClient.destroy();
            } catch {
              // ignore cleanup errors
            }
          }
          throw err;
        });
      connectPromise = pending;
    }
    return connectPromise;
  }

  async function configureKeyspaceEvents(events?: string): Promise<boolean> {
    try {
      const config = resolveRedisConfig(overrides);
      const redis = await getClient();
      await redis.configSet('notify-keyspace-events', events ?? config.keyspaceEvents);
      return true;
    } catch (err) {
      logConnectionHint(err);
      return false;
    }
  }

  async function subscribeExpiredKeys(onExpired: ExpiredKeyHandler): Promise<boolean> {
    if (subscriberStarted) return true;
    subscriberStarted = true;

    let nextSubscriber: RedisClientType | null = null;
    try {
      const configured = await configureKeyspaceEvents();
      if (!configured) {
        subscriberStarted = false;
        return false;
      }

      const config = resolveRedisConfig(overrides);
      nextSubscriber = (await getClient()).duplicate() as RedisClientType;
      nextSubscriber.on('error', (err) => {
        console.error(`[Redis] Subscriber error: ${formatRedisError(err)}`);
      });
      nextSubscriber.on('ready', () => {
        void configureKeyspaceEvents();
      });
      nextSubscriber.on('end', () => {
        if (subscriber === nextSubscriber) {
          subscriber = null;
          subscriberStarted = false;
        }
      });
      await nextSubscriber.connect();

      await nextSubscriber.subscribe(config.expiredChannel, async (key) => {
        try {
          await onExpired(key);
        } catch (err) {
          console.error(`[Redis] Failed to handle expired key ${key}: ${formatRedisError(err)}`);
        }
      });
      subscriber = nextSubscriber;
      return true;
    } catch (err) {
      subscriberStarted = false;
      await safelyCloseClient(nextSubscriber);
      console.error(`[Redis] Failed to start expiration listener: ${formatRedisError(err)}`);
      return false;
    }
  }

  async function close(): Promise<void> {
    const activeSubscriber = subscriber;
    const activeClient = client;

    subscriber = null;
    client = null;
    connectPromise = null;
    subscriberStarted = false;

    await safelyCloseClient(activeSubscriber);
    await safelyCloseClient(activeClient);
  }

  return {
    getClient,
    configureKeyspaceEvents,
    subscribeExpiredKeys,
    close,
  };
}

export const defaultRedisManager = createRedisClientManager();

export const getRedisClient = defaultRedisManager.getClient;
export const configureRedisKeyspaceEvents = defaultRedisManager.configureKeyspaceEvents;
export const subscribeRedisExpiredKeys = defaultRedisManager.subscribeExpiredKeys;
export const closeRedisClient = defaultRedisManager.close;
