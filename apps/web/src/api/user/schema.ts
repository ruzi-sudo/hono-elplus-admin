import type { z } from "zod";
import type { ApiResult } from "@hono-elplus-admin/shared/api";
import type { ApiResponse } from "../contract";
import type {
  LoginBodySchema,
  RegisterBodySchema,
  RefreshBodySchema,
  LoginDataSchema,
  RefreshDataSchema,
  UpdateMineSchema,
  ResetMinePasswordSchema
} from "@hono-elplus-admin/shared/validation";

export type Result<T> = ApiResult<T>;

export type OperationResult = Result<Record<string, never>>;

/** Login input derived from the runtime contract. */
export type LoginRequest = Required<z.infer<typeof LoginBodySchema>>;

/** Registration input derived from the runtime contract. */
export type RegisterRequest = Required<z.infer<typeof RegisterBodySchema>>;

/** Refresh input derived from the runtime contract. */
export type RefreshTokenRequest = Required<z.infer<typeof RefreshBodySchema>>;

/** Validated login success payload. */
export type LoginResult = Required<z.infer<typeof LoginDataSchema>>;

export type UserResult = Result<LoginResult>;

/** Validated refresh success payload. */
export type RefreshTokenResult = Result<Required<z.infer<typeof RefreshDataSchema>>>;

export type UserInfo = ApiResponse<"/api/mine", "get">["data"];

export type UserInfoResult = Result<UserInfo>;

/** Profile update input derived from the runtime contract. */
export type UpdateMineRequest = z.infer<typeof UpdateMineSchema>;

/** Password update input derived from the runtime contract. */
export type ResetMinePasswordRequest = Required<z.infer<typeof ResetMinePasswordSchema>>;
