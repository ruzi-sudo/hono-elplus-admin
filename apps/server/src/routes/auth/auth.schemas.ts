import * as z from "zod";
import {
  isStrongPassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_MESSAGE,
} from "../../auth";
import { createDataResponseSchema, IdDataSchema } from "../../common/schemas";

export const CreateSessionBodySchema = z.object({
  username: z.string().trim().min(1).max(64).describe("Account username"),
  password: z.string().min(1).max(PASSWORD_MAX_LENGTH).describe("Account password"),
});

export const CreateRegistrationBodySchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .describe("Desired account username"),
    email: z.string().trim().email().max(128).describe("Account email address"),
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH)
      .max(PASSWORD_MAX_LENGTH)
      .refine(isStrongPassword, PASSWORD_POLICY_MESSAGE)
      .describe("Account password"),
    confirmPassword: z
      .string()
      .min(PASSWORD_MIN_LENGTH)
      .max(PASSWORD_MAX_LENGTH)
      .describe("Confirmation of account password"),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  });

export const RefreshTokenBodySchema = z.object({
  refreshToken: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Refresh token (optional when cookie set)"),
});

export const SessionDataSchema = z.object({
  username: z.string().describe("Authenticated username"),
  roles: z.array(z.string()).describe("Assigned role codes"),
  permissions: z.array(z.string()).describe("Granted button permissions"),
  apiPermissions: z.array(z.string()).describe("Granted API permission codes"),
  homePath: z.string().describe("Default role landing route"),
  accessToken: z.string().describe("Bearer access token"),
  refreshToken: z.string().describe("Refresh token for renewal"),
  expires: z.string().describe("Token expiration ISO 8601 UTC timestamp"),
});

export const RefreshTokenDataSchema = z.object({
  username: z.string().describe("Authenticated username"),
  roles: z.array(z.string()).describe("Current active role codes"),
  permissions: z.array(z.string()).describe("Current button permissions"),
  apiPermissions: z.array(z.string()).describe("Current API permission codes"),
  homePath: z.string().describe("Resolved role landing route"),
  accessToken: z.string().describe("Renewed bearer access token"),
  refreshToken: z.string().describe("Renewed refresh token"),
  expires: z.string().describe("Token expiration ISO 8601 UTC timestamp"),
});

export const SessionResponseSchema = createDataResponseSchema(SessionDataSchema);
export const RegistrationResponseSchema = createDataResponseSchema(IdDataSchema);
export const RefreshTokenResponseSchema = createDataResponseSchema(
  RefreshTokenDataSchema,
);
