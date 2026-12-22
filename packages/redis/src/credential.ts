import { createHash } from 'node:crypto';
import { defaultRedisManager, type RedisClientManager } from './client.js';
import { resolveTokenTtlConfig, type TokenTtlConfigInput } from './config.js';

export interface UserCredential {
  userId: number;
  username: string;
  onlineUserId: number;
  accessToken: string;
  refreshToken: string;
}

export type CredentialExpiredHandler = (onlineUserId: number) => Promise<void> | void;

export interface CredentialStoreOptions extends TokenTtlConfigInput {
  manager?: RedisClientManager;
  keyPrefix?: string;
}

export interface CredentialStore {
  getAccessTokenTtlSeconds: () => number;
  getRefreshTokenTtlSeconds: () => number;
  storeUserCredential: (data: UserCredential) => Promise<boolean>;
  replaceUserCredential: (oldData: UserCredential, newData: UserCredential) => Promise<boolean>;
  getUserCredentialByRefreshToken: (refreshToken: string) => Promise<UserCredential | null>;
  getOnlineUserIdByAccessToken: (token: string) => Promise<number | null>;
  getUserCredentialByOnlineUserId: (onlineUserId: number) => Promise<UserCredential | null>;
  removeUserCredentialByOnlineUserId: (onlineUserId: number) => Promise<boolean>;
  isAccessTokenOnline: (token: string) => Promise<boolean>;
  startCredentialExpirationListener: (onExpired: CredentialExpiredHandler) => Promise<void>;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function buildAccessTokenKey(token: string, prefix = 'auth'): string {
  return `${prefix}:token:${tokenHash(token)}`;
}

export function buildCredentialKey(onlineUserId: number, token: string, prefix = 'auth'): string {
  return `${prefix}:credential:${onlineUserId}:${tokenHash(token)}`;
}

export function buildRefreshTokenKey(token: string, prefix = 'auth'): string {
  return `${prefix}:refresh:${tokenHash(token)}`;
}

export function buildOnlineUserKey(onlineUserId: number, prefix = 'auth'): string {
  return `${prefix}:online:${onlineUserId}`;
}

export function parseOnlineUserIdFromCredentialKey(key: string, prefix = 'auth'): number | null {
  const pattern = new RegExp(`^${escapeRegExp(prefix)}:credential:(\\d+):`);
  const match = pattern.exec(key);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isFinite(id) ? id : null;
}

export function createCredentialStore(options: CredentialStoreOptions = {}): CredentialStore {
  const manager = options.manager ?? defaultRedisManager;
  const prefix = options.keyPrefix ?? 'auth';

  function getTtl() {
    return resolveTokenTtlConfig({
      accessTokenTtlSeconds: options.accessTokenTtlSeconds,
      refreshTokenTtlSeconds: options.refreshTokenTtlSeconds,
    });
  }

  function onlineUserPayload(data: UserCredential): string {
    return JSON.stringify({
      accessTokenKey: buildAccessTokenKey(data.accessToken, prefix),
      credentialKey: buildCredentialKey(data.onlineUserId, data.accessToken, prefix),
      refreshTokenKey: buildRefreshTokenKey(data.refreshToken, prefix),
    });
  }

  async function storeUserCredential(data: UserCredential): Promise<boolean> {
    try {
      const redis = await manager.getClient();
      const { accessTokenTtlSeconds, refreshTokenTtlSeconds } = getTtl();
      const payload = JSON.stringify(data);
      await redis
        .multi()
        .set(buildAccessTokenKey(data.accessToken, prefix), String(data.onlineUserId), {
          EX: accessTokenTtlSeconds,
        })
        .set(buildCredentialKey(data.onlineUserId, data.accessToken, prefix), payload, {
          EX: accessTokenTtlSeconds,
        })
        .set(buildRefreshTokenKey(data.refreshToken, prefix), payload, {
          EX: refreshTokenTtlSeconds,
        })
        .set(buildOnlineUserKey(data.onlineUserId, prefix), onlineUserPayload(data), {
          EX: refreshTokenTtlSeconds,
        })
        .exec();
      return true;
    } catch (err) {
      console.error('[Redis] Failed to store user credential:', err);
      return false;
    }
  }

  async function replaceUserCredential(
    oldData: UserCredential,
    newData: UserCredential,
  ): Promise<boolean> {
    try {
      const redis = await manager.getClient();
      const { accessTokenTtlSeconds, refreshTokenTtlSeconds } = getTtl();
      const payload = JSON.stringify(newData);
      await redis
        .multi()
        .del(buildAccessTokenKey(oldData.accessToken, prefix))
        .del(buildCredentialKey(oldData.onlineUserId, oldData.accessToken, prefix))
        .del(buildRefreshTokenKey(oldData.refreshToken, prefix))
        .set(buildAccessTokenKey(newData.accessToken, prefix), String(newData.onlineUserId), {
          EX: accessTokenTtlSeconds,
        })
        .set(buildCredentialKey(newData.onlineUserId, newData.accessToken, prefix), payload, {
          EX: accessTokenTtlSeconds,
        })
        .set(buildRefreshTokenKey(newData.refreshToken, prefix), payload, {
          EX: refreshTokenTtlSeconds,
        })
        .set(buildOnlineUserKey(newData.onlineUserId, prefix), onlineUserPayload(newData), {
          EX: refreshTokenTtlSeconds,
        })
        .exec();
      return true;
    } catch (err) {
      console.error('[Redis] Failed to replace user credential:', err);
      return false;
    }
  }

  async function getUserCredentialByRefreshToken(
    refreshToken: string,
  ): Promise<UserCredential | null> {
    try {
      const redis = await manager.getClient();
      const payload = await redis.get(buildRefreshTokenKey(refreshToken, prefix));
      if (!payload) return null;
      return JSON.parse(String(payload)) as UserCredential;
    } catch (err) {
      console.error('[Redis] Failed to read refresh credential:', err);
      return null;
    }
  }

  async function getOnlineUserIdByAccessToken(token: string): Promise<number | null> {
    try {
      const redis = await manager.getClient();
      const raw = await redis.get(buildAccessTokenKey(token, prefix));
      if (!raw) return null;
      const id = Number(raw);
      return Number.isSafeInteger(id) && id > 0 ? id : null;
    } catch (err) {
      console.error('[Redis] Failed to read onlineUserId by access token:', err);
      return null;
    }
  }

  async function getUserCredentialByOnlineUserId(
    onlineUserId: number,
  ): Promise<UserCredential | null> {
    try {
      const redis = await manager.getClient();
      const onlineRaw = await redis.get(buildOnlineUserKey(onlineUserId, prefix));
      if (!onlineRaw) return null;
      const keys = JSON.parse(String(onlineRaw)) as { credentialKey?: string };
      if (!keys.credentialKey) return null;
      const payload = await redis.get(keys.credentialKey);
      if (!payload) return null;
      return JSON.parse(String(payload)) as UserCredential;
    } catch (err) {
      console.error(`[Redis] Failed to read credential for online user ${onlineUserId}:`, err);
      return null;
    }
  }

  async function removeUserCredentialByOnlineUserId(onlineUserId: number): Promise<boolean> {
    try {
      const redis = await manager.getClient();
      const userKey = buildOnlineUserKey(onlineUserId, prefix);
      const payload = await redis.get(userKey);
      if (!payload) {
        await redis.del(userKey);
        return true;
      }

      const keys = JSON.parse(String(payload)) as {
        accessTokenKey?: string;
        credentialKey?: string;
        refreshTokenKey?: string;
      };

      const keysToDelete = [
        keys.accessTokenKey,
        keys.credentialKey,
        keys.refreshTokenKey,
        userKey,
      ].filter((key): key is string => Boolean(key));

      if (keysToDelete.length > 0) {
        await redis.del(keysToDelete);
      }
      return true;
    } catch (err) {
      console.error(`[Redis] Failed to remove credential for online user ${onlineUserId}:`, err);
      return false;
    }
  }

  async function isAccessTokenOnline(token: string): Promise<boolean> {
    try {
      const redis = await manager.getClient();
      return (await redis.exists(buildAccessTokenKey(token, prefix))) === 1;
    } catch (err) {
      console.error('[Redis] Failed to validate access token:', err);
      return false;
    }
  }

  async function startCredentialExpirationListener(
    onExpired: CredentialExpiredHandler,
  ): Promise<void> {
    await manager.subscribeExpiredKeys(async (key) => {
      const onlineUserId = parseOnlineUserIdFromCredentialKey(key, prefix);
      if (!onlineUserId) return;

      try {
        await onExpired(onlineUserId);
      } catch (err) {
        console.error(`[Redis] Failed to remove expired online user ${onlineUserId}:`, err);
      }
    });
  }

  return {
    getAccessTokenTtlSeconds: () => getTtl().accessTokenTtlSeconds,
    getRefreshTokenTtlSeconds: () => getTtl().refreshTokenTtlSeconds,
    storeUserCredential,
    replaceUserCredential,
    getUserCredentialByRefreshToken,
    getOnlineUserIdByAccessToken,
    getUserCredentialByOnlineUserId,
    removeUserCredentialByOnlineUserId,
    isAccessTokenOnline,
    startCredentialExpirationListener,
  };
}

export const defaultCredentialStore = createCredentialStore();

export const ACCESS_TOKEN_TTL_SECONDS = defaultCredentialStore.getAccessTokenTtlSeconds();
export const REFRESH_TOKEN_TTL_SECONDS = defaultCredentialStore.getRefreshTokenTtlSeconds();

export const getAccessTokenTtlSeconds = defaultCredentialStore.getAccessTokenTtlSeconds;
export const getRefreshTokenTtlSeconds = defaultCredentialStore.getRefreshTokenTtlSeconds;
export const storeUserCredential = defaultCredentialStore.storeUserCredential;
export const replaceUserCredential = defaultCredentialStore.replaceUserCredential;
export const getUserCredentialByRefreshToken =
  defaultCredentialStore.getUserCredentialByRefreshToken;
export const getOnlineUserIdByAccessToken = defaultCredentialStore.getOnlineUserIdByAccessToken;
export const getUserCredentialByOnlineUserId =
  defaultCredentialStore.getUserCredentialByOnlineUserId;
export const removeUserCredentialByOnlineUserId =
  defaultCredentialStore.removeUserCredentialByOnlineUserId;
export const isAccessTokenOnline = defaultCredentialStore.isAccessTokenOnline;
export const startCredentialExpirationListener =
  defaultCredentialStore.startCredentialExpirationListener;
