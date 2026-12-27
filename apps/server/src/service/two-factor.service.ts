import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { eq } from "drizzle-orm";
import { getRedisClient } from "@hono-elplus-admin/redis";
import { verifyPassword } from "../auth";
import {
  AUTH_SECRET_MIN_LENGTH,
  TWO_FACTOR_BACKUP_CODE_COUNT,
  TWO_FACTOR_CHALLENGE_TTL_SECONDS,
  TWO_FACTOR_ISSUER,
  TWO_FACTOR_REPLAY_TTL_SECONDS,
  TWO_FACTOR_SETUP_TTL_SECONDS,
  TWO_FACTOR_TOTP_DIGITS,
  TWO_FACTOR_TOTP_PERIOD_SECONDS,
  TWO_FACTOR_TOTP_WINDOW_STEPS,
} from "../common/constants";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from "../common/exception";
import { getDb } from "../db";
import { sysUsers } from "../db/schema";
import type { AuthenticatedUser } from "../middlewares/auth";
import {
  clearRevokedOnlineCredentials,
  revokeUserSessionsTx,
} from "./session-revocation";
import { assertCanManageUser } from "./user.service";

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const BACKUP_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const ENCRYPTED_PREFIX = "v1:";
const ENCRYPTION_SALT = "pureadmin-two-factor-salt-v1";
const ENCRYPTION_INFO = "two-factor-totp-secret-aes-256-gcm";
const FALLBACK_REPLAY_MAX_ENTRIES = 10_000;

const fallbackUsedSteps = new Map<string, number>();

export type TwoFactorChallengePayload =
  | {
      mode: "verify";
      userId: number;
      authUserId: string;
      username: string;
      priorRefreshToken?: string;
      priorAccessToken?: string;
    }
  | {
      mode: "setup";
      userId: number;
      authUserId: string;
      username: string;
      encryptedSecret: string;
      priorRefreshToken?: string;
      priorAccessToken?: string;
    };

export interface TwoFactorStatusDto {
  enabled: boolean;
  configured: boolean;
  confirmedAt: string | null;
  recoveryCodesRemaining: number;
}

export interface TwoFactorSetupDto {
  secret: string;
  otpauthUrl: string;
  issuer: string;
  accountName: string;
  expiresIn: number;
}

export interface TwoFactorEnableDto {
  enabled: true;
  confirmedAt: string;
  backupCodes: string[];
}

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.replace(/[\s=-]+/g, "").toUpperCase();
  if (!cleaned) {
    throw new Error("Empty Base32 secret");
  }
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx === -1) {
      throw new Error("Invalid Base32 character");
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(byteLength = 20): string {
  return base32Encode(randomBytes(byteLength));
}

function generateHotp(secretBuffer: Buffer, counter: number): string {
  const counterBuf = Buffer.alloc(8);
  const high = Math.floor(counter / 0x100000000);
  const low = counter >>> 0;
  counterBuf.writeUInt32BE(high, 0);
  counterBuf.writeUInt32BE(low, 4);

  const digest = createHmac("sha1", secretBuffer).update(counterBuf).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);
  const modulo = 10 ** TWO_FACTOR_TOTP_DIGITS;
  return String(binary % modulo).padStart(TWO_FACTOR_TOTP_DIGITS, "0");
}

export function generateTotpCode(
  secret: string,
  timestampMs: number = Date.now(),
): string {
  const key = base32Decode(secret);
  const step = Math.floor(timestampMs / 1000 / TWO_FACTOR_TOTP_PERIOD_SECONDS);
  return generateHotp(key, step);
}

/**
 * 校验 6 位 RFC 6238 TOTP 动态码，成功时返回命中的时间步长（用于防重放），失败返回 null。
 */
export function verifyTotpCode(
  secret: string,
  candidateCode: string,
  timestampMs: number = Date.now(),
  windowSteps: number = TWO_FACTOR_TOTP_WINDOW_STEPS,
): number | null {
  const normalized = candidateCode.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(normalized)) {
    return null;
  }

  let key: Buffer;
  try {
    key = base32Decode(secret);
  } catch {
    return null;
  }

  const candidateBuf = Buffer.from(normalized, "utf8");
  const currentStep = Math.floor(
    timestampMs / 1000 / TWO_FACTOR_TOTP_PERIOD_SECONDS,
  );
  let matchedStep: number | null = null;

  for (let offset = -windowSteps; offset <= windowSteps; offset += 1) {
    const step = currentStep + offset;
    if (step < 0) continue;
    const expectedBuf = Buffer.from(generateHotp(key, step), "utf8");
    if (
      expectedBuf.length === candidateBuf.length &&
      timingSafeEqual(expectedBuf, candidateBuf)
    ) {
      matchedStep = step;
    }
  }
  return matchedStep;
}

export function buildOtpauthUrl(
  accountName: string,
  secret: string,
  issuer: string = TWO_FACTOR_ISSUER,
): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(accountName)}`;
  const params = new URLSearchParams({
    secret,
    issuer,
    algorithm: "SHA1",
    digits: String(TWO_FACTOR_TOTP_DIGITS),
    period: String(TWO_FACTOR_TOTP_PERIOD_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

function deriveEncryptionKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const master =
    env.TWO_FACTOR_ENCRYPTION_KEY?.trim() ||
    env.BETTER_AUTH_SECRET?.trim() ||
    "";
  if (master.length < AUTH_SECRET_MIN_LENGTH) {
    throw new ServiceUnavailableException(
      "Two-factor encryption key is not configured",
    );
  }
  return Buffer.from(
    hkdfSync("sha256", master, ENCRYPTION_SALT, ENCRYPTION_INFO, 32),
  );
}

export function encryptTwoFactorSecret(
  plainSecret: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const key = deriveEncryptionKey(env);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plainSecret, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${ENCRYPTED_PREFIX}${iv.toString("base64url")}:${tag.toString("base64url")}:${encrypted.toString("base64url")}`;
}

export function decryptTwoFactorSecret(
  encryptedValue: string,
  env: NodeJS.ProcessEnv = process.env,
): string {
  if (!encryptedValue.startsWith(ENCRYPTED_PREFIX)) {
    throw new Error("Unsupported two-factor secret format");
  }
  const parts = encryptedValue.slice(ENCRYPTED_PREFIX.length).split(":");
  if (parts.length !== 3) {
    throw new Error("Malformed two-factor secret payload");
  }
  const [ivB64, tagB64, cipherB64] = parts;
  const key = deriveEncryptionKey(env);
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    Buffer.from(ivB64, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherB64, "base64url")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

function generateSingleBackupCode(): string {
  const bytes = randomBytes(8);
  let chars = "";
  for (let i = 0; i < 8; i += 1) {
    chars += BACKUP_CODE_ALPHABET[bytes[i] % BACKUP_CODE_ALPHABET.length];
  }
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}`;
}

export function generateBackupCodes(
  count: number = TWO_FACTOR_BACKUP_CODE_COUNT,
): string[] {
  const codes = new Set<string>();
  while (codes.size < count) {
    codes.add(generateSingleBackupCode());
  }
  return [...codes];
}

export function normalizeRecoveryCode(rawCode: string): string {
  return rawCode.replace(/[\s-]+/g, "").toUpperCase();
}

function hashSingleBackupCode(code: string, saltHex?: string): string {
  const salt = saltHex ?? randomBytes(16).toString("hex");
  const normalized = normalizeRecoveryCode(code);
  const digest = createHash("sha256")
    .update(`${salt}:${normalized}`)
    .digest("hex");
  return `${salt}:${digest}`;
}

export function hashBackupCodes(codes: readonly string[]): string[] {
  return codes.map((code) => hashSingleBackupCode(code));
}

export function serializeBackupCodes(hashes: readonly string[]): string {
  return JSON.stringify(hashes);
}

export function parseBackupCodes(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is string => typeof item === "string" && item.includes(":"),
    );
  } catch {
    return [];
  }
}

export function matchBackupCodeIndex(
  hashes: readonly string[],
  candidateCode: string,
): number {
  const normalized = normalizeRecoveryCode(candidateCode);
  if (!/^[A-Z2-9]{8}$/.test(normalized)) {
    return -1;
  }

  let matchedIndex = -1;
  for (let i = 0; i < hashes.length; i += 1) {
    const [salt, expectedHex] = hashes[i].split(":");
    if (!salt || !expectedHex) continue;
    const actualHex = createHash("sha256")
      .update(`${salt}:${normalized}`)
      .digest("hex");
    const expectedBuf = Buffer.from(expectedHex, "utf8");
    const actualBuf = Buffer.from(actualHex, "utf8");
    if (
      expectedBuf.length === actualBuf.length &&
      timingSafeEqual(expectedBuf, actualBuf)
    ) {
      matchedIndex = i;
    }
  }
  return matchedIndex;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function buildPendingSetupKey(userId: number): string {
  return `2fa:setup:${userId}`;
}

function buildChallengeKey(token: string): string {
  return `2fa:challenge:${sha256Hex(token)}`;
}

function buildReplayStepKey(userId: number, step: number): string {
  return `2fa:used-step:${userId}:${step}`;
}

async function claimTotpStep(userId: number, step: number): Promise<boolean> {
  const key = buildReplayStepKey(userId, step);
  try {
    const client = await getRedisClient();
    const result = await client.set(key, "1", {
      NX: true,
      EX: TWO_FACTOR_REPLAY_TTL_SECONDS,
    });
    return result === "OK";
  } catch {
    const now = Date.now();
    const existing = fallbackUsedSteps.get(key);
    if (existing && existing > now) {
      return false;
    }
    if (fallbackUsedSteps.size >= FALLBACK_REPLAY_MAX_ENTRIES) {
      for (const [k, expiresAt] of fallbackUsedSteps) {
        if (expiresAt <= now) fallbackUsedSteps.delete(k);
      }
      if (fallbackUsedSteps.size >= FALLBACK_REPLAY_MAX_ENTRIES) {
        const firstKey = fallbackUsedSteps.keys().next().value;
        if (firstKey) fallbackUsedSteps.delete(firstKey);
      }
    }
    fallbackUsedSteps.set(key, now + TWO_FACTOR_REPLAY_TTL_SECONDS * 1000);
    return true;
  }
}

export async function createTwoFactorChallenge(
  payload: TwoFactorChallengePayload,
  ttlSeconds: number = payload.mode === "setup"
    ? TWO_FACTOR_SETUP_TTL_SECONDS
    : TWO_FACTOR_CHALLENGE_TTL_SECONDS,
): Promise<{ challengeToken: string; expiresIn: number }> {
  const challengeToken = `2fa_${randomBytes(32).toString("base64url")}`;
  try {
    const client = await getRedisClient();
    await client.set(
      buildChallengeKey(challengeToken),
      JSON.stringify(payload),
      { EX: ttlSeconds },
    );
  } catch {
    throw new ServiceUnavailableException(
      "Two-factor verification service is temporarily unavailable",
    );
  }
  return {
    challengeToken,
    expiresIn: ttlSeconds,
  };
}

export async function createTwoFactorSetupChallenge(params: {
  userId: number;
  authUserId: string;
  username: string;
  priorRefreshToken?: string;
  priorAccessToken?: string;
}): Promise<{
  challengeToken: string;
  expiresIn: number;
  secret: string;
  otpauthUrl: string;
  issuer: string;
  accountName: string;
}> {
  const secret = generateTotpSecret();
  const encryptedSecret = encryptTwoFactorSecret(secret);
  const { challengeToken, expiresIn } = await createTwoFactorChallenge(
    {
      mode: "setup",
      userId: params.userId,
      authUserId: params.authUserId,
      username: params.username,
      encryptedSecret,
      priorRefreshToken: params.priorRefreshToken,
      priorAccessToken: params.priorAccessToken,
    },
    TWO_FACTOR_SETUP_TTL_SECONDS,
  );
  return {
    challengeToken,
    expiresIn,
    secret,
    otpauthUrl: buildOtpauthUrl(params.username, secret, TWO_FACTOR_ISSUER),
    issuer: TWO_FACTOR_ISSUER,
    accountName: params.username,
  };
}

export async function verifyLoginSetupTotpCode(
  userId: number,
  encryptedSecret: string,
  totpCode: string,
  options: {
    claimStep?: (uid: number, step: number) => Promise<boolean>;
    nowMs?: number;
  } = {},
): Promise<void> {
  const { claimStep = claimTotpStep, nowMs = Date.now() } = options;
  const trimmed = totpCode.trim().replace(/\s+/g, "");
  if (!/^\d{6}$/.test(trimmed)) {
    throw new UnauthorizedException(
      "Invalid 6-digit authenticator verification code",
    );
  }
  let plainSecret: string;
  try {
    plainSecret = decryptTwoFactorSecret(encryptedSecret);
  } catch {
    throw new UnauthorizedException(
      "Two-factor challenge expired, please sign in again",
    );
  }
  const matchedStep = verifyTotpCode(plainSecret, trimmed, nowMs);
  if (matchedStep === null || !(await claimStep(userId, matchedStep))) {
    throw new UnauthorizedException(
      "Invalid or expired two-factor verification code",
    );
  }
}

export async function finalizeLoginTwoFactorSetup(
  userId: number,
  encryptedSecret: string,
): Promise<{ backupCodes: string[] }> {
  const db = await getDb();
  const backupCodes = generateBackupCodes(TWO_FACTOR_BACKUP_CODE_COUNT);
  const hashedBackupCodes = hashBackupCodes(backupCodes);
  const now = new Date();

  const updated = await db.transaction(async (tx) => {
    const [lockedUser] = await tx
      .select({
        id: sysUsers.id,
        twoFactorEnabled: sysUsers.twoFactorEnabled,
        twoFactorSecret: sysUsers.twoFactorSecret,
      })
      .from(sysUsers)
      .where(eq(sysUsers.id, userId))
      .for("update");

    if (
      !lockedUser ||
      (lockedUser.twoFactorEnabled ?? 0) !== 1 ||
      Boolean(lockedUser.twoFactorSecret)
    ) {
      return false;
    }

    await tx
      .update(sysUsers)
      .set({
        twoFactorEnabled: 1,
        twoFactorSecret: encryptedSecret,
        twoFactorBackupCodes: serializeBackupCodes(hashedBackupCodes),
        twoFactorConfirmedAt: now,
        updatedAt: now,
      } as Partial<typeof sysUsers.$inferInsert>)
      .where(eq(sysUsers.id, userId));
    return true;
  });

  if (!updated) {
    throw new UnauthorizedException(
      "Two-factor challenge expired, please sign in again",
    );
  }

  await clearPendingTwoFactorSecret(userId);
  return { backupCodes };
}

export async function getTwoFactorChallenge(
  challengeToken: string,
): Promise<TwoFactorChallengePayload | null> {
  if (!challengeToken) return null;
  try {
    const client = await getRedisClient();
    const raw = await client.get(buildChallengeKey(challengeToken));
    if (!raw) return null;
    return JSON.parse(raw) as TwoFactorChallengePayload;
  } catch {
    throw new ServiceUnavailableException(
      "Two-factor verification service is temporarily unavailable",
    );
  }
}

export async function consumeTwoFactorChallenge(
  challengeToken: string,
): Promise<boolean> {
  if (!challengeToken) return false;
  try {
    const client = await getRedisClient();
    const deleted = await client.del(buildChallengeKey(challengeToken));
    return deleted === 1;
  } catch {
    throw new ServiceUnavailableException(
      "Two-factor verification service is temporarily unavailable",
    );
  }
}

async function storePendingTwoFactorSecret(
  userId: number,
  encryptedSecret: string,
): Promise<void> {
  try {
    const client = await getRedisClient();
    await client.set(buildPendingSetupKey(userId), encryptedSecret, {
      EX: TWO_FACTOR_SETUP_TTL_SECONDS,
    });
  } catch {
    throw new ServiceUnavailableException(
      "Two-factor setup storage is temporarily unavailable",
    );
  }
}

async function readPendingTwoFactorSecret(
  userId: number,
): Promise<string | null> {
  try {
    const client = await getRedisClient();
    return await client.get(buildPendingSetupKey(userId));
  } catch {
    throw new ServiceUnavailableException(
      "Two-factor setup storage is temporarily unavailable",
    );
  }
}

async function clearPendingTwoFactorSecret(userId: number): Promise<void> {
  try {
    const client = await getRedisClient();
    await client.del(buildPendingSetupKey(userId));
  } catch {
    /* best-effort cleanup */
  }
}

export async function getUserTwoFactorStatus(
  userId: number,
): Promise<TwoFactorStatusDto> {
  const db = await getDb();
  const [user] = await db
    .select({
      id: sysUsers.id,
      twoFactorEnabled: sysUsers.twoFactorEnabled,
      twoFactorSecret: sysUsers.twoFactorSecret,
      twoFactorBackupCodes: sysUsers.twoFactorBackupCodes,
      twoFactorConfirmedAt: sysUsers.twoFactorConfirmedAt,
    })
    .from(sysUsers)
    .where(eq(sysUsers.id, userId))
    .limit(1);

  if (!user) {
    throw new NotFoundException("User not found");
  }

  const enabled = (user.twoFactorEnabled ?? 0) === 1;
  const configured = enabled && Boolean(user.twoFactorSecret);
  return {
    enabled,
    configured,
    confirmedAt:
      configured && user.twoFactorConfirmedAt
        ? user.twoFactorConfirmedAt.toISOString()
        : null,
    recoveryCodesRemaining: configured
      ? parseBackupCodes(user.twoFactorBackupCodes).length
      : 0,
  };
}

export async function setupUserTwoFactor(
  userId: number,
  currentPassword: string,
): Promise<TwoFactorSetupDto> {
  const db = await getDb();
  const [user] = await db
    .select({
      id: sysUsers.id,
      username: sysUsers.username,
      password: sysUsers.password,
      twoFactorEnabled: sysUsers.twoFactorEnabled,
      twoFactorSecret: sysUsers.twoFactorSecret,
    })
    .from(sysUsers)
    .where(eq(sysUsers.id, userId))
    .limit(1);

  if (!user) {
    throw new NotFoundException("User not found");
  }
  if ((user.twoFactorEnabled ?? 0) === 1 && Boolean(user.twoFactorSecret)) {
    throw new ConflictException("Two-factor authentication is already enabled");
  }
  if (!(await verifyPassword(currentPassword, user.password))) {
    throw new BadRequestException("Current password is incorrect");
  }

  const secret = generateTotpSecret();
  const encrypted = encryptTwoFactorSecret(secret);
  await storePendingTwoFactorSecret(userId, encrypted);

  return {
    secret,
    otpauthUrl: buildOtpauthUrl(user.username, secret, TWO_FACTOR_ISSUER),
    issuer: TWO_FACTOR_ISSUER,
    accountName: user.username,
    expiresIn: TWO_FACTOR_SETUP_TTL_SECONDS,
  };
}

export async function enableUserTwoFactor(
  userId: number,
  totpCode: string,
): Promise<TwoFactorEnableDto> {
  const db = await getDb();
  const [user] = await db
    .select({
      id: sysUsers.id,
      twoFactorEnabled: sysUsers.twoFactorEnabled,
      twoFactorSecret: sysUsers.twoFactorSecret,
    })
    .from(sysUsers)
    .where(eq(sysUsers.id, userId))
    .limit(1);

  if (!user) {
    throw new NotFoundException("User not found");
  }
  if ((user.twoFactorEnabled ?? 0) === 1 && Boolean(user.twoFactorSecret)) {
    throw new ConflictException("Two-factor authentication is already enabled");
  }

  const pendingEncrypted = await readPendingTwoFactorSecret(userId);
  if (!pendingEncrypted) {
    throw new BadRequestException(
      "Two-factor setup session expired, please start again",
    );
  }

  let plainSecret: string;
  try {
    plainSecret = decryptTwoFactorSecret(pendingEncrypted);
  } catch {
    throw new BadRequestException(
      "Two-factor setup session is invalid, please start again",
    );
  }

  const matchedStep = verifyTotpCode(plainSecret, totpCode);
  if (matchedStep === null || !(await claimTotpStep(userId, matchedStep))) {
    throw new BadRequestException("Invalid or expired verification code");
  }

  const backupCodes = generateBackupCodes(TWO_FACTOR_BACKUP_CODE_COUNT);
  const hashedBackupCodes = hashBackupCodes(backupCodes);
  const now = new Date();

  await db
    .update(sysUsers)
    .set({
      twoFactorEnabled: 1,
      twoFactorSecret: pendingEncrypted,
      twoFactorBackupCodes: serializeBackupCodes(hashedBackupCodes),
      twoFactorConfirmedAt: now,
      updatedAt: now,
    } as Partial<typeof sysUsers.$inferInsert>)
    .where(eq(sysUsers.id, userId));

  await clearPendingTwoFactorSecret(userId);

  return {
    enabled: true,
    confirmedAt: now.toISOString(),
    backupCodes,
  };
}

export async function verifyUserTwoFactorCode(
  userId: number,
  twoFactorCode: string,
  options: { allowRecoveryCode?: boolean; authError?: boolean } = {},
): Promise<{ usedRecoveryCode: boolean }> {
  const { allowRecoveryCode = true, authError = false } = options;
  const throwInvalid = (message: string): never => {
    if (authError) throw new UnauthorizedException(message);
    throw new BadRequestException(message);
  };

  const db = await getDb();
  const [user] = await db
    .select({
      id: sysUsers.id,
      twoFactorEnabled: sysUsers.twoFactorEnabled,
      twoFactorSecret: sysUsers.twoFactorSecret,
    })
    .from(sysUsers)
    .where(eq(sysUsers.id, userId))
    .limit(1);

  if (!user || (user.twoFactorEnabled ?? 0) !== 1 || !user.twoFactorSecret) {
    throwInvalid("Two-factor authentication is not enabled");
  }

  const trimmed = twoFactorCode.trim();
  if (/^\d{6}$/.test(trimmed.replace(/\s+/g, ""))) {
    let plainSecret: string;
    try {
      plainSecret = decryptTwoFactorSecret(user!.twoFactorSecret!);
    } catch {
      throw new ServiceUnavailableException(
        "Two-factor configuration could not be decrypted",
      );
    }

    const matchedStep = verifyTotpCode(plainSecret, trimmed);
    if (matchedStep === null || !(await claimTotpStep(userId, matchedStep))) {
      throwInvalid("Invalid or expired two-factor verification code");
    }
    return { usedRecoveryCode: false };
  }

  if (!allowRecoveryCode) {
    throwInvalid("Invalid 6-digit authenticator verification code");
  }

  const consumed = await db.transaction(async (tx) => {
    const [lockedUser] = await tx
      .select({
        id: sysUsers.id,
        twoFactorEnabled: sysUsers.twoFactorEnabled,
        twoFactorBackupCodes: sysUsers.twoFactorBackupCodes,
      })
      .from(sysUsers)
      .where(eq(sysUsers.id, userId))
      .for("update");

    if (!lockedUser || (lockedUser.twoFactorEnabled ?? 0) !== 1) {
      return false;
    }

    const hashes = parseBackupCodes(lockedUser.twoFactorBackupCodes);
    const matchIndex = matchBackupCodeIndex(hashes, trimmed);
    if (matchIndex === -1) {
      return false;
    }

    const remaining = hashes.filter((_, idx) => idx !== matchIndex);
    await tx
      .update(sysUsers)
      .set({
        twoFactorBackupCodes: serializeBackupCodes(remaining),
        updatedAt: new Date(),
      } as Partial<typeof sysUsers.$inferInsert>)
      .where(eq(sysUsers.id, userId));
    return true;
  });

  if (!consumed) {
    throwInvalid("Invalid two-factor verification or recovery code");
  }

  return { usedRecoveryCode: true };
}

export async function disableUserTwoFactor(
  userId: number,
  currentPassword: string,
  twoFactorCode: string,
): Promise<void> {
  const db = await getDb();
  const [user] = await db
    .select({
      id: sysUsers.id,
      password: sysUsers.password,
      twoFactorEnabled: sysUsers.twoFactorEnabled,
      twoFactorSecret: sysUsers.twoFactorSecret,
    })
    .from(sysUsers)
    .where(eq(sysUsers.id, userId))
    .limit(1);

  if (!user) {
    throw new NotFoundException("User not found");
  }
  if ((user.twoFactorEnabled ?? 0) !== 1 || !user.twoFactorSecret) {
    throw new BadRequestException("Two-factor authentication is not configured");
  }
  if (!(await verifyPassword(currentPassword, user.password))) {
    throw new BadRequestException("Current password is incorrect");
  }

  await verifyUserTwoFactorCode(userId, twoFactorCode, {
    allowRecoveryCode: true,
    authError: false,
  });

  await db
    .update(sysUsers)
    .set({
      twoFactorEnabled: 0,
      twoFactorSecret: null,
      twoFactorBackupCodes: null,
      twoFactorConfirmedAt: null,
      updatedAt: new Date(),
    } as Partial<typeof sysUsers.$inferInsert>)
    .where(eq(sysUsers.id, userId));

  await clearPendingTwoFactorSecret(userId);
}

export async function regenerateUserBackupCodes(
  userId: number,
  currentPassword: string,
  totpCode: string,
): Promise<{ backupCodes: string[] }> {
  const db = await getDb();
  const [user] = await db
    .select({
      id: sysUsers.id,
      password: sysUsers.password,
      twoFactorEnabled: sysUsers.twoFactorEnabled,
      twoFactorSecret: sysUsers.twoFactorSecret,
    })
    .from(sysUsers)
    .where(eq(sysUsers.id, userId))
    .limit(1);

  if (!user) {
    throw new NotFoundException("User not found");
  }
  if ((user.twoFactorEnabled ?? 0) !== 1 || !user.twoFactorSecret) {
    throw new BadRequestException("Two-factor authentication is not configured");
  }
  if (!(await verifyPassword(currentPassword, user.password))) {
    throw new BadRequestException("Current password is incorrect");
  }

  await verifyUserTwoFactorCode(userId, totpCode, {
    allowRecoveryCode: false,
    authError: false,
  });

  const backupCodes = generateBackupCodes(TWO_FACTOR_BACKUP_CODE_COUNT);
  const hashedBackupCodes = hashBackupCodes(backupCodes);

  await db
    .update(sysUsers)
    .set({
      twoFactorBackupCodes: serializeBackupCodes(hashedBackupCodes),
      updatedAt: new Date(),
    } as Partial<typeof sysUsers.$inferInsert>)
    .where(eq(sysUsers.id, userId));

  return { backupCodes };
}

export async function adminResetUserTwoFactor(
  targetUserId: number,
  actor: AuthenticatedUser,
): Promise<void> {
  const db = await getDb();
  const revokedOnlineSessions = await db.transaction(async (tx) => {
    await assertCanManageUser(actor, targetUserId, "reset-2fa", tx);

    await tx
      .update(sysUsers)
      .set({
        twoFactorEnabled: 0,
        twoFactorSecret: null,
        twoFactorBackupCodes: null,
        twoFactorConfirmedAt: null,
        updatedAt: new Date(),
      } as Partial<typeof sysUsers.$inferInsert>)
      .where(eq(sysUsers.id, targetUserId));

    return revokeUserSessionsTx(tx, [targetUserId]);
  });

  await Promise.all([
    clearRevokedOnlineCredentials(revokedOnlineSessions),
    clearPendingTwoFactorSecret(targetUserId),
  ]);
}
