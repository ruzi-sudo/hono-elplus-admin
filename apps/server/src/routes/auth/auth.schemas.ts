import { createSuccessSchema } from "../../common/schemas";
import {
  LoginBodySchema as SharedLoginBodySchema,
  RegisterBodySchema as SharedRegisterBodySchema,
  RefreshBodySchema as SharedRefreshBodySchema,
  LoginDataSchema,
  RefreshDataSchema
} from "@hono-elplus-admin/shared/validation";

// Shared schemas can be created before the server loads Zod's OpenAPI extension.
// Cloning here preserves their checks while constructing an extended server instance.
export const LoginBodySchema = SharedLoginBodySchema.clone().openapi({
  example: { username: "admin", password: "admin123" }
});
export const RegisterBodySchema = SharedRegisterBodySchema.clone().openapi({
  example: {
    username: "new_user",
    email: "user@example.com",
    password: "Admin123",
    confirmPassword: "Admin123"
  }
});
export const RefreshBodySchema = SharedRefreshBodySchema.clone().openapi({
  example: { refreshToken: "opaque-refresh-token" }
});
export const LoginResponseSchema = createSuccessSchema(LoginDataSchema);
export const RefreshResponseSchema = createSuccessSchema(RefreshDataSchema);
