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

export const VerifyTwoFactorSessionBodySchema = z
  .object({
    challengeToken: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .openapi({
        description: "登录第一步返回的一次性挑战令牌",
        example: "2fa_9kL3mN8pQ2vX5zW1cB7nF4jH6sD0aY",
      }),
    twoFactorCode: z
      .string()
      .trim()
      .min(6)
      .max(32)
      .openapi({
        description: "6 位动态验证码或一次性恢复码",
        example: "482913",
      }),
  })
  .openapi({ description: "登录 2FA 二次验证请求参数" });

export const TwoFactorChallengeDataSchema = z
  .object({
    requiresTwoFactor: z
      .literal(true)
      .openapi({ description: "是否需继续完成 2FA 二次验证", example: true }),
    setupRequired: z
      .boolean()
      .openapi({ description: "是否需先扫码绑定验证器后再登录", example: false }),
    challengeToken: z.string().openapi({
      description: "两步登录一次性挑战令牌",
      example: "2fa_9kL3mN8pQ2vX5zW1cB7nF4jH6sD0aY",
    }),
    expiresIn: z
      .number()
      .int()
      .positive()
      .openapi({ description: "挑战令牌剩余有效秒数", example: 300 }),
    secret: z
      .string()
      .optional()
      .openapi({
        description: "首次绑定时返回的 Base32 密钥",
        example: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
      }),
    otpauthUrl: z
      .string()
      .optional()
      .openapi({
        description: "首次绑定时用于生成二维码的 otpauth URI",
        example:
          "otpauth://totp/HonoElplusAdmin:operator?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=HonoElplusAdmin&algorithm=SHA1&digits=6&period=30",
      }),
    issuer: z
      .string()
      .optional()
      .openapi({ description: "首次绑定时展示的发行方名称", example: "HonoElplusAdmin" }),
    accountName: z
      .string()
      .optional()
      .openapi({ description: "首次绑定时展示的账号名", example: "operator" }),
  })
  .openapi({ description: "两步登录 2FA 挑战信息" });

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

export const TwoFactorSessionDataSchema = SessionDataSchema.extend({
  backupCodes: z
    .array(z.string())
    .optional()
    .openapi({
      description: "首次强制绑定完成后一次性签发的 8 组恢复码",
      example: ["A7K9-M2P4", "C3N8-R5T2"],
    }),
}).openapi({ description: "2FA 登录会话与可选首次绑定恢复码" });

export const SessionResponseSchema = createDataResponseSchema(SessionDataSchema);
export const TwoFactorSessionResponseSchema = createDataResponseSchema(
  TwoFactorSessionDataSchema,
);
export const TwoFactorChallengeResponseSchema = createDataResponseSchema(
  TwoFactorChallengeDataSchema,
);
export const RegistrationResponseSchema = createDataResponseSchema(IdDataSchema);
export const RefreshTokenResponseSchema = createDataResponseSchema(
  RefreshTokenDataSchema,
);
