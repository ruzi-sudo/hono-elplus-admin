import bcrypt from "bcryptjs";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@hono-elplus-admin/shared/validation";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { bearer } from "better-auth/plugins";
import { env } from "./env";
import { getDb } from "@hono-elplus-admin/db";
import {
  authAccounts,
  authSessions,
  authUsers,
  authVerifications
} from "@hono-elplus-admin/db/schema";

const AUTH_BASE_PATH = "/api/auth";
const AUTH_EMAIL_DOMAIN = "auth.local";
export { PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH };
export const PASSWORD_HASH_ROUNDS = 10;
const SESSION_EXPIRES_IN_SECONDS = 604800;
const SESSION_UPDATE_AGE_SECONDS = 86400;
const AUTH_BASE_URL = env.BETTER_AUTH_URL ?? `http://127.0.0.1:${env.PORT}`;

let authPromise: ReturnType<typeof createAuth> | null = null;

async function createAuth() {
  const db = await getDb();

  return betterAuth({
    baseURL: AUTH_BASE_URL,
    basePath: AUTH_BASE_PATH,
    secret: env.BETTER_AUTH_SECRET,
    database: drizzleAdapter(db, {
      provider: "mysql",
      schema: {
        user: authUsers,
        session: authSessions,
        account: authAccounts,
        verification: authVerifications
      }
    }),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      maxPasswordLength: PASSWORD_MAX_LENGTH,
      password: {
        hash: password => bcrypt.hash(password, PASSWORD_HASH_ROUNDS),
        verify: ({ hash, password }) => bcrypt.compare(password, hash)
      }
    },
    user: {
      additionalFields: {
        legacyUserId: {
          type: "number",
          required: true,
          input: true
        }
      }
    },
    session: {
      expiresIn: SESSION_EXPIRES_IN_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS
    },
    advanced: {
      trustedProxyHeaders: env.TRUST_PROXY
    },
    plugins: [bearer()]
  });
}

export function getAuth(_request?: Request) {
  authPromise ??= createAuth();
  return authPromise;
}

export function getAuthEmail(legacyUserId: number): string {
  return `user-${legacyUserId}@${AUTH_EMAIL_DOMAIN}`;
}
