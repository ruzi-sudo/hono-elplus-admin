import { z } from "@hono/zod-openapi";
import {
  isStrongPassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_MESSAGE,
} from "../../auth";
import { createDataResponseSchema, IdDataSchema } from "../../common/schemas";

export const CreateSessionBodySchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .openapi({ description: "登录账号用户名", example: "operator" }),
    password: z
      .string()
      .min(1)
      .max(PASSWORD_MAX_LENGTH)
      .openapi({ description: "登录账号密码", example: "StrongPass#2026" }),
  })
  .openapi({ description: "登录会话请求参数" });

export const CreateRegistrationBodySchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .openapi({ description: "新账号用户名（2-64 位）", example: "alice" }),
    email: z
      .string()
      .trim()
      .email()
      .max(128)
      .openapi({ description: "账号联系邮箱", example: "alice@company.com" }),
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH)
      .max(PASSWORD_MAX_LENGTH)
      .refine(isStrongPassword, PASSWORD_POLICY_MESSAGE)
      .openapi({
        description: "账号密码（8-128 位，至少包含两类字符）",
        example: "AlicePass#2026",
      }),
    confirmPassword: z
      .string()
      .min(PASSWORD_MIN_LENGTH)
      .max(PASSWORD_MAX_LENGTH)
      .openapi({
        description: "确认密码（须与 password 一致）",
        example: "AlicePass#2026",
      }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "Passwords do not match",
    path: ["confirmPassword"],
  })
  .openapi({ description: "注册新账号请求参数" });

export const RefreshTokenBodySchema = z
  .object({
    refreshToken: z
      .string()
      .trim()
      .min(1)
      .optional()
      .openapi({
        description: "刷新令牌（浏览器存在 HttpOnly Cookie 时可省略）",
        example: "rft_9kL3mN8pQ2vX5zW1cB7nF4jH6sD0aY",
      }),
  })
  .openapi({ description: "刷新访问令牌请求参数" });

export const SessionDataSchema = z
  .object({
    username: z
      .string()
      .openapi({ description: "当前登录用户名", example: "operator" }),
    role: z
      .string()
      .openapi({ description: "用户唯一角色编码", example: "admin" }),
    permissions: z.array(z.string()).openapi({
      description: "已授权按钮权限标识列表",
      example: ["*:*:*"],
    }),
    apiPermissions: z.array(z.string()).openapi({
      description: "已授权服务端接口权限编码列表",
      example: ["*"],
    }),
    homePath: z
      .string()
      .openapi({ description: "角色默认首页路由路径", example: "/welcome" }),
    accessToken: z.string().openapi({
      description: "Bearer 访问令牌",
      example: "atk_7pQ2vX5zW1cB7nF4jH6sD0aY9kL3mN",
    }),
    refreshToken: z.string().openapi({
      description: "用于续期的刷新令牌",
      example: "rft_9kL3mN8pQ2vX5zW1cB7nF4jH6sD0aY",
    }),
    expires: z.string().openapi({
      description: "访问令牌过期时间（ISO 8601 UTC）",
      example: "2026-12-25T08:00:00.000Z",
    }),
  })
  .openapi({ description: "登录会话与授权快照" });

export const RefreshTokenDataSchema = z
  .object({
    username: z
      .string()
      .openapi({ description: "当前登录用户名", example: "operator" }),
    role: z
      .string()
      .openapi({ description: "当前生效的角色编码", example: "admin" }),
    permissions: z.array(z.string()).openapi({
      description: "最新按钮权限标识列表",
      example: ["*:*:*"],
    }),
    apiPermissions: z.array(z.string()).openapi({
      description: "最新服务端接口权限编码列表",
      example: ["*"],
    }),
    homePath: z
      .string()
      .openapi({ description: "解析后的角色默认首页路径", example: "/welcome" }),
    accessToken: z.string().openapi({
      description: "新签发的 Bearer 访问令牌",
      example: "atk_2mN8pQ4vX7zW9cB1nF6jH3sD5aY0kL",
    }),
    refreshToken: z.string().openapi({
      description: "轮换后的新刷新令牌",
      example: "rft_4vX7zW9cB1nF6jH3sD5aY0kL2mN8pQ",
    }),
    expires: z.string().openapi({
      description: "新访问令牌过期时间（ISO 8601 UTC）",
      example: "2026-12-25T16:00:00.000Z",
    }),
  })
  .openapi({ description: "刷新后的会话凭据与权限快照" });

export const SessionResponseSchema = createDataResponseSchema(SessionDataSchema);
export const RegistrationResponseSchema = createDataResponseSchema(IdDataSchema);
export const RefreshTokenResponseSchema = createDataResponseSchema(
  RefreshTokenDataSchema,
);
