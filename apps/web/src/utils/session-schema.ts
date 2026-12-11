import { z } from "zod";

const TokenSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expires: z.number().finite().nonnegative()
});

const StoredUserSchema = TokenSchema.omit({ accessToken: true }).extend({
  username: z.string(),
  nickname: z.string().optional(),
  roles: z.array(z.string()),
  permissions: z.array(z.string()).optional(),
  apiPermissions: z.array(z.string()).optional(),
  homePath: z.string().optional()
});

/** Validated browser identity metadata; it never grants server-side authorization. */
export type StoredUser = z.infer<typeof StoredUserSchema>;

function decodeJson(value: unknown): unknown {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

/** Restore token cookies without throwing on malformed JSON or field types. */
export function parseStoredToken(value: unknown) {
  const result = TokenSchema.safeParse(decodeJson(value));
  if (!result.success) return undefined;
  return {
    accessToken: result.data.accessToken,
    refreshToken: result.data.refreshToken,
    expires: result.data.expires
  };
}

/** Restore the existing user-info format without trusting TypeScript assertions. */
export function parseStoredUser(value: unknown): StoredUser | undefined {
  const result = StoredUserSchema.safeParse(decodeJson(value));
  return result.success ? result.data : undefined;
}
