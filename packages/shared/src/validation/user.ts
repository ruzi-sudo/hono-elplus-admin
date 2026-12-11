import { z } from "zod";
import { UsernameSchema, EmailSchema, PasswordSchema, ExistingPasswordSchema } from "./fields.ts";

/** Editable current-user profile fields. */
export const UpdateMineSchema = z.object({
  username: UsernameSchema.optional(),
  email: EmailSchema.optional(),
  remark: z.string().max(255).optional()
});
/** Verify the existing credential unchanged; enforce the write policy on its replacement. */
export const ResetMinePasswordSchema = z.object({
  currentPassword: ExistingPasswordSchema,
  password: PasswordSchema
});
/** User creation request. */
export const CreateUserSchema = z.object({
  username: UsernameSchema,
  password: PasswordSchema,
  email: EmailSchema,
  status: z.coerce.number().optional(),
  roleIds: z.array(z.number()).optional(),
  remark: z.string().optional()
});
/** User update request; passwords have a separate endpoint. */
export const UpdateUserSchema = CreateUserSchema.omit({ password: true }).partial().extend({
  id: z.number()
});
/** Parsed user creation request. */
export type CreateUser = z.infer<typeof CreateUserSchema>;
/** Parsed user update request. */
export type UpdateUser = z.infer<typeof UpdateUserSchema>;
