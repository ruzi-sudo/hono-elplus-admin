import { createHash } from "node:crypto";
import { createClient, type RedisClientType } from "redis";
import { eq, lt } from "drizzle-orm";
import { getDb } from "@hono-elplus-admin/db";
import { authSessions, sysOnlineUsers } from "@hono-elplus-admin/db/schema";
import { ServiceUnavailableException } from "../common/exception";
import { env } from "../env";

const REDIS_URL = env.REDIS_URL;
/** Validated access credential lifetime in seconds. */
export const ACCESS_TOKEN_TTL_SECONDS = env.ACCESS_TOKEN_TTL_SECONDS;
/** Validated refresh credential lifetime in seconds. */
export const REFRESH_TOKEN_TTL_SECONDS = env.REFRESH_TOKEN_TTL_SECONDS;
// Revocation metadata outlives refresh credentials and delayed expiry events.
const ONLINE_INDEX_TTL_SECONDS = REFRESH_TOKEN_TTL_SECONDS + 60;

let client: RedisClientType | null = null;
let subscriber: RedisClientType | null = null;
let connectPromise: Promise<RedisClientType> | null = null;
let subscriberStarted = false;
let hasLoggedConnectionHint = false;
let listenerTimer: ReturnType<typeof setInterval> | null = null;
let listenerPromise: Promise<void> | null = null;

interface UserCredential {
  userId: number;
  username: string;
  onlineUserId: number;
  accessToken: string;
  refreshToken: string;
}

function tokenHash(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

function accessTokenKey(token: string): string {
  return `auth:token:${tokenHash(token)}`;
}

function credentialKey(onlineUserId: number, token: string): string {
  return `auth:credential:${onlineUserId}:${tokenHash(token)}`;
}

function refreshTokenKey(token: string): string {
  return `auth:refresh:${tokenHash(token)}`;
}

function onlineUserKey(onlineUserId: number): string {
  return `auth:online:${onlineUserId}`;
}

function onlineUserPayload(data: UserCredential): string {
  return JSON.stringify({
    accessTokenKey: accessTokenKey(data.accessToken),
    credentialKey: credentialKey(data.onlineUserId, data.accessToken),
    refreshTokenKey: refreshTokenKey(data.refreshToken)
  });
}

function parseOnlineUserIdFromCredentialKey(key: string): number | null {
  const match = /^auth:online:(\d+)$/.exec(key);
  if (!match) return null;
  const id = Number(match[1]);
  return Number.isFinite(id) ? id : null;
}

function formatRedisError(_err: unknown): string {
  // Driver errors can echo URLs, passwords or command arguments.
  return "Redis operation unavailable";
}

function logRedisConnectionHint(err: unknown): void {
  if (hasLoggedConnectionHint) return;
  hasLoggedConnectionHint = true;
  console.error(
    `[Redis] ${formatRedisError(err)}. ` +
      "Start Redis with `docker compose -f docker/docker-compose.yml up -d redis` or set REDIS_URL."
  );
}

export async function getRedisClient(): Promise<RedisClientType> {
  if (connectPromise) return connectPromise;
  if (client?.isReady) return client;
  if (!connectPromise) {
    if (client?.isOpen) client.destroy();
    const connectingClient = createClient({
      url: REDIS_URL,
      disableOfflineQueue: true,
      socket: { connectTimeout: 1500, reconnectStrategy: false }
    }) as RedisClientType;
    client = connectingClient;
    client.on("error", err => {
      logRedisConnectionHint(err);
    });
    connectPromise = connectingClient
      .connect()
      .then(() => {
        hasLoggedConnectionHint = false;
        return connectingClient;
      })
      .catch(err => {
        logRedisConnectionHint(err);
        throw new ServiceUnavailableException(undefined, err);
      })
      .finally(() => {
        connectPromise = null;
      });
  }
  return connectPromise;
}

export async function configureRedisKeyspaceEvents(): Promise<boolean> {
  try {
    const redis = await getRedisClient();
    await redis.configSet("notify-keyspace-events", "Ex");
    return true;
  } catch (err) {
    logRedisConnectionHint(err);
    return false;
  }
}

export async function storeUserCredential(data: UserCredential): Promise<boolean> {
  try {
    const redis = await getRedisClient();
    const payload = JSON.stringify(data);
    await redis
      .multi()
      .set(accessTokenKey(data.accessToken), String(data.onlineUserId), {
        EX: ACCESS_TOKEN_TTL_SECONDS
      })
      .set(credentialKey(data.onlineUserId, data.accessToken), payload, {
        EX: ACCESS_TOKEN_TTL_SECONDS
      })
      .set(refreshTokenKey(data.refreshToken), payload, { EX: REFRESH_TOKEN_TTL_SECONDS })
      .set(onlineUserKey(data.onlineUserId), onlineUserPayload(data), {
        EX: ONLINE_INDEX_TTL_SECONDS
      })
      .exec();
    return true;
  } catch (err) {
    logRedisConnectionHint(err);
    throw new ServiceUnavailableException();
  }
}

export async function replaceUserCredential(
  oldData: UserCredential,
  newData: UserCredential
): Promise<boolean> {
  try {
    const redis = await getRedisClient();
    const payload = JSON.stringify(newData);
    const result = await redis.eval(
      `local key = KEYS[1]
       local expected = ARGV[1]
       if redis.call('GET', key) ~= expected then return 0 end
       if redis.call('EXISTS', KEYS[6]) == 0 then return 0 end
       redis.call('DEL', KEYS[2], KEYS[3], key)
       redis.call('SET', KEYS[4], ARGV[2], 'EX', ARGV[3])
       redis.call('SET', KEYS[5], ARGV[6], 'EX', ARGV[3])
        redis.call('SET', KEYS[6], ARGV[5], 'EX', ARGV[7])
        redis.call('SET', KEYS[7], ARGV[6], 'EX', ARGV[4])
       return 1`,
      {
        keys: [
          refreshTokenKey(oldData.refreshToken),
          accessTokenKey(oldData.accessToken),
          credentialKey(oldData.onlineUserId, oldData.accessToken),
          accessTokenKey(newData.accessToken),
          credentialKey(newData.onlineUserId, newData.accessToken),
          onlineUserKey(newData.onlineUserId),
          refreshTokenKey(newData.refreshToken)
        ],
        arguments: [
          JSON.stringify(oldData),
          String(newData.onlineUserId),
          String(ACCESS_TOKEN_TTL_SECONDS),
          String(REFRESH_TOKEN_TTL_SECONDS),
          onlineUserPayload(newData),
          payload,
          String(ONLINE_INDEX_TTL_SECONDS)
        ]
      }
    );
    return result === 1;
  } catch (err) {
    logRedisConnectionHint(err);
    throw new ServiceUnavailableException();
  }
}

export async function getUserCredentialByRefreshToken(
  refreshToken: string
): Promise<UserCredential | null> {
  try {
    const redis = await getRedisClient();
    const payload = await redis.get(refreshTokenKey(refreshToken));
    if (!payload) return null;
    const credential = JSON.parse(String(payload)) as UserCredential;
    // Previously issued equal-token credentials must never let access masquerade as refresh.
    if (credential.accessToken === refreshToken || credential.refreshToken !== refreshToken)
      return null;
    return credential;
  } catch (err) {
    logRedisConnectionHint(err);
    throw new ServiceUnavailableException();
  }
}

export async function removeUserCredentialByOnlineUserId(onlineUserId: number): Promise<boolean> {
  try {
    const redis = await getRedisClient();
    const index = await redis.get(onlineUserKey(onlineUserId));
    if (index) {
      const keys = JSON.parse(String(index)) as { refreshTokenKey: string };
      const payload = await redis.get(keys.refreshTokenKey);
      if (payload) {
        const credential = JSON.parse(String(payload)) as UserCredential;
        const db = await getDb();
        await db.delete(authSessions).where(eq(authSessions.token, credential.accessToken));
      }
    }
    await redis.eval(
      `local payload = redis.call('GET', KEYS[1])
       if payload then
         local data = cjson.decode(payload)
         redis.call('DEL', data.accessTokenKey, data.credentialKey, data.refreshTokenKey)
       end
       redis.call('DEL', KEYS[1])
       return 1`,
      { keys: [onlineUserKey(onlineUserId)], arguments: [] }
    );
    return true;
  } catch (err) {
    logRedisConnectionHint(err);
    throw new ServiceUnavailableException();
  }
}

export async function isAccessTokenOnline(token: string): Promise<boolean> {
  try {
    const redis = await getRedisClient();
    return (await redis.exists(accessTokenKey(token))) === 1;
  } catch (err) {
    logRedisConnectionHint(err);
    throw new ServiceUnavailableException();
  }
}

export async function allowLoginAttempt(username: string, ip: string): Promise<boolean> {
  try {
    const redis = await getRedisClient();
    const account = createHash("sha256").update(username.trim().toLowerCase()).digest("hex");
    const source = createHash("sha256").update(ip).digest("hex");
    const keys = [`auth:login:account:${account}`, `auth:login:source:${source}`];
    const result = await redis.eval(
      `for i = 1, #KEYS do
         local count = redis.call('INCR', KEYS[i])
         if count == 1 then redis.call('EXPIRE', KEYS[i], 900) end
         if count > 10 then return 0 end
       end
       return 1`,
      { keys, arguments: [] }
    );
    return result === 1;
  } catch (err) {
    logRedisConnectionHint(err);
    throw new ServiceUnavailableException();
  }
}

export async function clearLoginAttempts(username: string, ip: string): Promise<void> {
  try {
    const redis = await getRedisClient();
    const account = createHash("sha256").update(username.trim().toLowerCase()).digest("hex");
    const source = createHash("sha256").update(ip).digest("hex");
    await redis.del([`auth:login:account:${account}`, `auth:login:source:${source}`]);
  } catch (err) {
    logRedisConnectionHint(err);
    throw new ServiceUnavailableException();
  }
}

export async function startCredentialExpirationListener(): Promise<void> {
  if (!listenerTimer) {
    listenerTimer = setInterval(() => void startCredentialExpirationListener(), 30_000);
    listenerTimer.unref();
  }
  if (listenerPromise) return listenerPromise;
  listenerPromise = maintainCredentialExpirationListener().finally(() => {
    listenerPromise = null;
  });
  return listenerPromise;
}

async function maintainCredentialExpirationListener(): Promise<void> {
  try {
    const redis = await getRedisClient();
    // Pub/Sub cannot replay events missed during an outage.
    const db = await getDb();
    const rows = await db
      .select({ id: sysOnlineUsers.id })
      .from(sysOnlineUsers)
      .where(lt(sysOnlineUsers.loginTime, new Date(Date.now() - REFRESH_TOKEN_TTL_SECONDS * 1000)));
    for (const row of rows) {
      if ((await redis.exists(onlineUserKey(row.id))) === 0) {
        await db.delete(sysOnlineUsers).where(eq(sysOnlineUsers.id, row.id));
      }
    }
  } catch (err) {
    logRedisConnectionHint(err);
  }
  if (subscriberStarted && subscriber?.isReady) return;
  subscriberStarted = false;

  try {
    const configured = await configureRedisKeyspaceEvents();
    if (!configured) {
      subscriberStarted = false;
      return;
    }
    if (subscriber?.isOpen) subscriber.destroy();
    subscriber = (await getRedisClient()).duplicate({
      socket: { connectTimeout: 1500, reconnectStrategy: false }
    }) as RedisClientType;
    subscriber.on("error", err => {
      console.error(`[Redis] Subscriber error: ${formatRedisError(err)}`);
    });
    await subscriber.connect();
    await subscriber.subscribe("__keyevent@0__:expired", async key => {
      const onlineUserId = parseOnlineUserIdFromCredentialKey(key);
      if (!onlineUserId) return;

      try {
        const redis = await getRedisClient();
        if (await redis.exists(onlineUserKey(onlineUserId))) return;
        const db = await getDb();
        await db.delete(sysOnlineUsers).where(eq(sysOnlineUsers.id, onlineUserId));
      } catch (err) {
        logRedisConnectionHint(err);
      }
    });
    subscriberStarted = true;
  } catch (err) {
    subscriberStarted = false;
    console.error(`[Redis] Failed to start expiration listener: ${formatRedisError(err)}`);
  }
}

/** Stop maintenance and release Redis connections during graceful shutdown. */
export async function closeRedisConnections(): Promise<void> {
  if (listenerTimer) clearInterval(listenerTimer);
  listenerTimer = null;
  await listenerPromise;
  await connectPromise?.catch(() => {});
  if (subscriber?.isOpen) subscriber.destroy();
  if (client?.isOpen) client.destroy();
  subscriber = null;
  client = null;
  subscriberStarted = false;
}
