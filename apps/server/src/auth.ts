import bcrypt from "bcryptjs";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import "./env";
import {
  AUTH_BASE_PATH,
  AUTH_EMAIL_DOMAIN,
  AUTH_SECRET_MIN_LENGTH,
  DEFAULT_SERVER_PORT,
  PASSWORD_HASH_ROUNDS,
  PASSWORD_LEGACY_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_MESSAGE,
  SESSION_EXPIRES_IN_SECONDS,
  SESSION_UPDATE_AGE_SECONDS,
} from "./common/constants";
import { getDb } from "./db";
import {
  authAccounts,
  authSessions,
  authUsers,
  authVerifications,
} from "./db/schema";

export {
  PASSWORD_MIN_LENGTH,
  PASSWORD_LEGACY_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_HASH_ROUNDS,
  PASSWORD_POLICY_MESSAGE,
};

export async function hashPassword(password: string): Promise<string> {
  if (typeof Bun !== "undefined" && typeof Bun.password?.hash === "function") {
    return Bun.password.hash(password, {
      algorithm: "bcrypt",
      cost: PASSWORD_HASH_ROUNDS,
    });
  }
  return bcrypt.hash(password, PASSWORD_HASH_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  if (typeof Bun !== "undefined" && typeof Bun.password?.verify === "function") {
    try {
      return await Bun.password.verify(password, hash);
    } catch {
      return false;
    }
  }
  return bcrypt.compare(password, hash);
}

export function isStrongPassword(password: string): boolean {
  if (
    password.length < PASSWORD_MIN_LENGTH ||
    password.length > PASSWORD_MAX_LENGTH
  ) {
    return false;
  }
  if (/[\s\u0000-\u001f\u007f]/.test(password)) {
    return false;
  }
  let categories = 0;
  if (/[a-z]/.test(password)) categories += 1;
  if (/[A-Z]/.test(password)) categories += 1;
  if (/[0-9]/.test(password)) categories += 1;
  if (/[^A-Za-z0-9\s]/.test(password)) categories += 1;
  return categories >= 2;
}
const AUTH_BASE_URL =
  process.env.BETTER_AUTH_URL?.trim() ||
  `http://127.0.0.1:${process.env.PORT || DEFAULT_SERVER_PORT}`;

let authPromise: ReturnType<typeof createAuth> | null = null;

function getSecret(): string {
  const secret = process.env.BETTER_AUTH_SECRET?.trim();
  if (!secret || secret.length < AUTH_SECRET_MIN_LENGTH) {
    throw new Error(
      `BETTER_AUTH_SECRET must be configured with at least ${AUTH_SECRET_MIN_LENGTH} characters`,
    );
  }
  return secret;
}

async function createAuth() {
  const db = await getDb();

  return betterAuth({
    baseURL: AUTH_BASE_URL,
    basePath: AUTH_BASE_PATH,
    secret: getSecret(),
    database: drizzleAdapter(db, {
      provider: "mysql",
      schema: {
        user: authUsers,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications,
      },
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_LEGACY_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      password: {
        hash: (password) => hashPassword(password),
        verify: ({ hash, password }) => verifyPassword(password, hash),
      },
    },
    user: {
      additionalFields: {
        legacyUserId: {
          type: "number",
          required: true,
          input: true,
        },
      },
    },
    session: {
      expiresIn: SESSION_EXPIRES_IN_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
    },
    advanced: {
      trustedProxyHeaders: process.env.TRUST_PROXY === "true",
    },
    plugins: [bearer()],
  });
}

export function getAuth(_request?: Request) {
  authPromise ??= createAuth();
  return authPromise;
}

export function getAuthEmail(legacyUserId: number): string {
  return `user-${legacyUserId}@${AUTH_EMAIL_DOMAIN}`;
}
