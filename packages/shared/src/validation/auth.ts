import { z } from "zod";
import { UsernameSchema, PasswordSchema, ExistingPasswordSchema, EmailSchema } from "./fields.ts";
/** Login request fields. */
export const LoginBodySchema = z.object({
  username: UsernameSchema,
  password: ExistingPasswordSchema
});
/** Registration fields, before the cross-field confirmation check. */
export const RegisterFieldsSchema = z.object({
  username: UsernameSchema,
  email: EmailSchema,
  password: PasswordSchema,
  confirmPassword: PasswordSchema
});
/** Registration rejects mismatched confirmation at the confirmation field. */
export const RegisterBodySchema = RegisterFieldsSchema.refine(
  value => value.password === value.confirmPassword,
  { message: "Passwords do not match", path: ["confirmPassword"] }
);
/** Refresh credential request. */
export const RefreshBodySchema = z.object({ refreshToken: z.string().min(1) });
/** Authentication expiry is an ISO timestamp with an explicit timezone. */
export const AuthExpiresSchema = z.string().datetime({ offset: true });
/** Validated refresh success data, before persistence. */
export const RefreshDataSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  expires: AuthExpiresSchema
});
/** Validated login success data, before persistence. */
export const LoginDataSchema = RefreshDataSchema.extend({
  username: z.string(),
  roles: z.array(z.string()),
  permissions: z.array(z.string()),
  apiPermissions: z.array(z.string()),
  homePath: z.string()
});
/** Parsed login request. */
export type LoginBody = z.infer<typeof LoginBodySchema>;
/** Parsed registration request. */
export type RegisterBody = z.infer<typeof RegisterBodySchema>;
/** Parsed refresh request. */
export type RefreshBody = z.infer<typeof RefreshBodySchema>;
/** Validated login success data. */
export type LoginData = z.infer<typeof LoginDataSchema>;
/** Validated refresh success data. */
export type RefreshData = z.infer<typeof RefreshDataSchema>;
