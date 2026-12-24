import { createHash } from 'node:crypto';
import { defaultRedisManager, type RedisClientManager } from './client.js';
import { resolveTokenTtlConfig, type TokenTtlConfigInput } from './config.js';

export type CredentialRevocationReason = 'replaced' | 'forced_offline';
export type OnlineSessionState = 'active' | 'idle';

export interface RemoveCredentialOptions {
  reason?: CredentialRevocationReason;
  reasonTtlSeconds?: number;
  userId?: number;
}

export interface UserCredential {
  userId: number;
  username: string;
  onlineUserId: number;
  sessionId?: string;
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
  getUserOnlineUserIds: (userId: number) => Promise<number[]>;
  getOnlineSessionStates: (
    onlineUserIds: number[],
  ) => Promise<Map<number, OnlineSessionState> | null>;
  getActiveOnlineUserIds: (onlineUserIds: number[]) => Promise<Set<number> | null>;
  getRevokedTokenReason: (token: string) => Promise<CredentialRevocationReason | null>;
  removeUserCredentialByOnlineUserId: (
    onlineUserId: number,
    options?: RemoveCredentialOptions,
  ) => Promise<boolean>;
  isAccessTokenOnline: (token: string) => Promise<boolean>;
  startCredentialExpirationListener: (onExpired: CredentialExpiredHandler) => Promise<void>;
}

const DEFAULT_REVOKED_REASON_TTL_SECONDS = 3600;

interface OnlineUserIndexPayload {
  userId?: number;
  accessTokenKey?: string;
  credentialKey?: string;
  refreshTokenKey?: string;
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

export function buildUserOnlineSetKey(userId: number, prefix = 'auth'): string {
  return `${prefix}:user-online:${userId}`;
}

export function buildRevokedTokenKey(tokenHashValue: string, prefix = 'auth'): string {
  return `${prefix}:revoked:${tokenHashValue}`;
}

export function parseOnlineUserIdFromOnlineKey(key: string, prefix = 'auth'): number | null {
  const escaped = escapeRegExp(prefix);
  const onlinePattern = new RegExp(`^${escaped}:online:(\\d+)$`);
  const onlineMatch = onlinePattern.exec(key);
  if (onlineMatch) {
    const id = Number(onlineMatch[1]);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }
  return null;
}

export function parseOnlineUserIdFromCredentialKey(key: string, prefix = 'auth'): number | null {
  const escaped = escapeRegExp(prefix);
  const credentialPattern = new RegExp(`^${escaped}:credential:(\\d+):`);
  const credentialMatch = credentialPattern.exec(key);
  if (credentialMatch) {
    const id = Number(credentialMatch[1]);
    return Number.isSafeInteger(id) && id > 0 ? id : null;
  }

  return parseOnlineUserIdFromOnlineKey(key, prefix);
}

function extractHashFromKey(key: string | undefined, segment: 'token' | 'refresh', prefix: string): string | null {
  if (!key) return null;
  const expectedPrefix = `${prefix}:${segment}:`;
  if (!key.startsWith(expectedPrefix)) return null;
  const hash = key.slice(expectedPrefix.length);
  return hash || null;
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
    const payload: OnlineUserIndexPayload = {
      userId: data.userId,
      accessTokenKey: buildAccessTokenKey(data.accessToken, prefix),
      credentialKey: buildCredentialKey(data.onlineUserId, data.accessToken, prefix),
      refreshTokenKey: buildRefreshTokenKey(data.refreshToken, prefix),
    };
    return JSON.stringify(payload);
  }

  async function storeUserCredential(data: UserCredential): Promise<boolean> {
    try {
      const redis = await manager.getClient();
      const { accessTokenTtlSeconds, refreshTokenTtlSeconds } = getTtl();
      const payload = JSON.stringify(data);
      const userOnlineSetKey = buildUserOnlineSetKey(data.userId, prefix);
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
        .sAdd(userOnlineSetKey, String(data.onlineUserId))
        .expire(userOnlineSetKey, refreshTokenTtlSeconds)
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
      const userOnlineSetKey = buildUserOnlineSetKey(newData.userId, prefix);

      const tx = redis.multi();
      tx.del(buildAccessTokenKey(oldData.accessToken, prefix));
      tx.del(buildCredentialKey(oldData.onlineUserId, oldData.accessToken, prefix));
      tx.del(buildRefreshTokenKey(oldData.refreshToken, prefix));

      if (oldData.onlineUserId !== newData.onlineUserId) {
        tx.del(buildOnlineUserKey(oldData.onlineUserId, prefix));
        tx.sRem(buildUserOnlineSetKey(oldData.userId, prefix), String(oldData.onlineUserId));
      }

      tx.set(buildAccessTokenKey(newData.accessToken, prefix), String(newData.onlineUserId), {
        EX: accessTokenTtlSeconds,
      });
      tx.set(buildCredentialKey(newData.onlineUserId, newData.accessToken, prefix), payload, {
        EX: accessTokenTtlSeconds,
      });
      tx.set(buildRefreshTokenKey(newData.refreshToken, prefix), payload, {
        EX: refreshTokenTtlSeconds,
      });
      tx.set(buildOnlineUserKey(newData.onlineUserId, prefix), onlineUserPayload(newData), {
        EX: refreshTokenTtlSeconds,
      });
      tx.sAdd(userOnlineSetKey, String(newData.onlineUserId));
      tx.expire(userOnlineSetKey, refreshTokenTtlSeconds);
      await tx.exec();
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
      const keys = JSON.parse(String(onlineRaw)) as OnlineUserIndexPayload;
      if (keys.credentialKey) {
        const payload = await redis.get(keys.credentialKey);
        if (payload) return JSON.parse(String(payload)) as UserCredential;
      }
      if (keys.refreshTokenKey) {
        const refreshPayload = await redis.get(keys.refreshTokenKey);
        if (refreshPayload) return JSON.parse(String(refreshPayload)) as UserCredential;
      }
      return null;
    } catch (err) {
      console.error(`[Redis] Failed to read credential for online user ${onlineUserId}:`, err);
      return null;
    }
  }

  async function getUserOnlineUserIds(userId: number): Promise<number[]> {
    try {
      const redis = await manager.getClient();
      const members = await redis.sMembers(buildUserOnlineSetKey(userId, prefix));
      return members
        .map((member) => Number(member))
        .filter((id) => Number.isSafeInteger(id) && id > 0);
    } catch (err) {
      console.error(`[Redis] Failed to list online user ids for user ${userId}:`, err);
      return [];
    }
  }

  async function getOnlineSessionStates(
    onlineUserIds: number[],
  ): Promise<Map<number, OnlineSessionState> | null> {
    const uniqueIds = [...new Set(onlineUserIds.filter((id) => Number.isSafeInteger(id) && id > 0))];
    if (uniqueIds.length === 0) return new Map();

    try {
      const redis = await manager.getClient();
      const onlineKeys = uniqueIds.map((id) => buildOnlineUserKey(id, prefix));
      const onlinePayloads = await redis.mGet(onlineKeys);

      const candidates: Array<{
        id: number;
        credentialKey?: string;
        refreshTokenKey?: string;
      }> = [];
      for (let idx = 0; idx < uniqueIds.length; idx += 1) {
        const raw = onlinePayloads[idx];
        if (!raw) continue;
        try {
          const parsed = JSON.parse(String(raw)) as OnlineUserIndexPayload;
          if (parsed.credentialKey || parsed.refreshTokenKey) {
            candidates.push({
              id: uniqueIds[idx],
              credentialKey: parsed.credentialKey,
              refreshTokenKey: parsed.refreshTokenKey,
            });
          }
        } catch {
          // Malformed payload treated as inactive
        }
      }

      if (candidates.length === 0) return new Map();

      const lookupKeys: string[] = [];
      const keyOwners: Array<{
        id: number;
        index: number;
        kind: 'credential' | 'refresh';
      }> = [];
      for (const candidate of candidates) {
        if (candidate.credentialKey) {
          keyOwners.push({ id: candidate.id, index: lookupKeys.length, kind: 'credential' });
          lookupKeys.push(candidate.credentialKey);
        }
        if (candidate.refreshTokenKey) {
          keyOwners.push({ id: candidate.id, index: lookupKeys.length, kind: 'refresh' });
          lookupKeys.push(candidate.refreshTokenKey);
        }
      }

      if (lookupKeys.length === 0) return new Map();

      const payloads = await redis.mGet(lookupKeys);
      const states = new Map<number, OnlineSessionState>();
      for (const owner of keyOwners) {
        if (!payloads[owner.index]) continue;
        if (owner.kind === 'credential') {
          states.set(owner.id, 'active');
        } else if (!states.has(owner.id)) {
          states.set(owner.id, 'idle');
        }
      }
      return states;
    } catch (err) {
      console.error('[Redis] Failed to verify active online user ids:', err);
      return null;
    }
  }

  async function getActiveOnlineUserIds(
    onlineUserIds: number[],
  ): Promise<Set<number> | null> {
    const states = await getOnlineSessionStates(onlineUserIds);
    if (states === null) return null;
    return new Set(states.keys());
  }

  async function getRevokedTokenReason(
    token: string,
  ): Promise<CredentialRevocationReason | null> {
    if (!token) return null;
    try {
      const redis = await manager.getClient();
      const reason = await redis.get(buildRevokedTokenKey(tokenHash(token), prefix));
      if (reason === 'replaced' || reason === 'forced_offline') {
        return reason;
      }
      return null;
    } catch (err) {
      console.error('[Redis] Failed to read revoked token reason:', err);
      return null;
    }
  }

  async function removeUserCredentialByOnlineUserId(
    onlineUserId: number,
    removeOptions: RemoveCredentialOptions = {},
  ): Promise<boolean> {
    try {
      const redis = await manager.getClient();
      const userKey = buildOnlineUserKey(onlineUserId, prefix);
      const payload = await redis.get(userKey);
      if (!payload) {
        const tx = redis.multi();
        tx.del(userKey);
        if (removeOptions.userId) {
          tx.sRem(buildUserOnlineSetKey(removeOptions.userId, prefix), String(onlineUserId));
        }
        await tx.exec();
        return true;
      }

      const keys = JSON.parse(String(payload)) as OnlineUserIndexPayload;
      const keysToDelete = [
        keys.accessTokenKey,
        keys.credentialKey,
        keys.refreshTokenKey,
        userKey,
      ].filter((key): key is string => Boolean(key));

      const tx = redis.multi();
      if (keysToDelete.length > 0) {
        tx.del(keysToDelete);
      }

      const targetUserId = removeOptions.userId ?? keys.userId;
      if (targetUserId && Number.isSafeInteger(targetUserId) && targetUserId > 0) {
        tx.sRem(buildUserOnlineSetKey(targetUserId, prefix), String(onlineUserId));
      }

      if (removeOptions.reason) {
        const reasonTtl =
          removeOptions.reasonTtlSeconds && removeOptions.reasonTtlSeconds > 0
            ? removeOptions.reasonTtlSeconds
            : DEFAULT_REVOKED_REASON_TTL_SECONDS;
        const accessHash = extractHashFromKey(keys.accessTokenKey, 'token', prefix);
        const refreshHash = extractHashFromKey(keys.refreshTokenKey, 'refresh', prefix);
        if (accessHash) {
          tx.set(buildRevokedTokenKey(accessHash, prefix), removeOptions.reason, {
            EX: reasonTtl,
          });
        }
        if (refreshHash && refreshHash !== accessHash) {
          tx.set(buildRevokedTokenKey(refreshHash, prefix), removeOptions.reason, {
            EX: reasonTtl,
          });
        }
      }

      await tx.exec();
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
      const onlineUserId = parseOnlineUserIdFromOnlineKey(key, prefix);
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
    getUserOnlineUserIds,
    getOnlineSessionStates,
    getActiveOnlineUserIds,
    getRevokedTokenReason,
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
export const getUserOnlineUserIds = defaultCredentialStore.getUserOnlineUserIds;
export const getOnlineSessionStates = defaultCredentialStore.getOnlineSessionStates;
export const getActiveOnlineUserIds = defaultCredentialStore.getActiveOnlineUserIds;
export const getRevokedTokenReason = defaultCredentialStore.getRevokedTokenReason;
export const removeUserCredentialByOnlineUserId =
  defaultCredentialStore.removeUserCredentialByOnlineUserId;
export const isAccessTokenOnline = defaultCredentialStore.isAccessTokenOnline;
export const startCredentialExpirationListener =
  defaultCredentialStore.startCredentialExpirationListener;
