import { createRoute } from "@hono/zod-openapi";
import {
  BadRequestResponse,
  ConflictResponse,
  ForbiddenResponse,
  InternalErrorResponse,
  ServiceUnavailableResponse,
  TooManyRequestsResponse,
  UnauthorizedResponse,
  ValidationErrorResponse,
} from "../../common/schemas";
import {
  CreateRegistrationBodySchema,
  CreateSessionBodySchema,
  RefreshTokenBodySchema,
  RefreshTokenResponseSchema,
  RegistrationResponseSchema,
  SessionResponseSchema,
  TwoFactorChallengeResponseSchema,
  TwoFactorSessionResponseSchema,
  VerifyTwoFactorSessionBodySchema,
} from "./auth.schemas";

const SESSION_EXAMPLE = {
  data: {
    username: "operator",
    role: "admin",
    permissions: ["*:*:*"],
    apiPermissions: ["*"],
    homePath: "/welcome",
    accessToken: "atk_7pQ2vX5zW1cB7nF4jH6sD0aY9kL3mN",
    refreshToken: "rft_9kL3mN8pQ2vX5zW1cB7nF4jH6sD0aY",
    expires: "2026-12-25T08:00:00.000Z",
  },
};

export const createSession = createRoute({
  method: "post",
  path: "/auth/sessions",
  tags: ["认证与会话"],
  summary: "用户名密码登录",
  description:
    "校验用户名和密码并创建登录会话；若账号未开启 2FA 则返回 201 会话与刷新 Cookie，若已开启 2FA 则返回 200 挑战令牌供后续二次校验。",
  security: [],
  request: {
    body: {
      required: true,
      description: "登录凭据参数",
      content: {
        "application/json": {
          schema: CreateSessionBodySchema,
          example: {
            username: "operator",
            password: "StrongPass#2026",
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: "账号已启用 2FA，需完成动态码校验或首次扫码绑定",
      content: {
        "application/json": {
          schema: TwoFactorChallengeResponseSchema,
          example: {
            data: {
              requiresTwoFactor: true,
              setupRequired: false,
              challengeToken: "2fa_9kL3mN8pQ2vX5zW1cB7nF4jH6sD0aY",
              expiresIn: 300,
            },
          },
        },
      },
    },
    201: {
      description: "登录成功并签发新会话",
      content: {
        "application/json": {
          schema: SessionResponseSchema,
          example: SESSION_EXAMPLE,
        },
      },
    },
    400: BadRequestResponse,
    401: {
      description: "用户名或密码错误",
      content: {
        "application/json": {
          schema: UnauthorizedResponse.content["application/json"].schema,
          example: { code: 401, message: "Invalid username or password" },
        },
      },
    },
    403: {
      description: "账号已停用或触发登录 CSRF 来源校验拦截",
      content: {
        "application/json": {
          schema: ForbiddenResponse.content["application/json"].schema,
          example: { code: 403, message: "Account is disabled" },
        },
      },
    },
    422: ValidationErrorResponse,
    429: TooManyRequestsResponse,
    500: InternalErrorResponse,
    503: ServiceUnavailableResponse,
  },
});

export const verifyTwoFactorSession = createRoute({
  method: "post",
  path: "/auth/sessions/two-factor",
  tags: ["认证与会话"],
  summary: "完成 2FA 二次验证或首次绑定登录",
  description:
    "使用登录第一步返回的一次性挑战令牌与 6 位 TOTP 动态码（已绑定账号亦支持恢复码）完成二次校验或首次强制绑定，并正式签发访问令牌与 HttpOnly 刷新 Cookie。",
  security: [],
  request: {
    body: {
      required: true,
      description: "2FA 登录验证参数",
      content: {
        "application/json": {
          schema: VerifyTwoFactorSessionBodySchema,
          example: {
            challengeToken: "2fa_9kL3mN8pQ2vX5zW1cB7nF4jH6sD0aY",
            twoFactorCode: "482913",
          },
        },
      },
    },
  },
  responses: {
    201: {
      description: "2FA 验证通过并签发登录会话",
      content: {
        "application/json": {
          schema: TwoFactorSessionResponseSchema,
          example: SESSION_EXAMPLE,
        },
      },
    },
    400: BadRequestResponse,
    401: {
      description: "挑战令牌失效或 2FA 验证码错误",
      content: {
        "application/json": {
          schema: UnauthorizedResponse.content["application/json"].schema,
          example: {
            code: 401,
            message: "Invalid or expired two-factor verification code",
          },
        },
      },
    },
    403: {
      description: "账号已停用或触发 CSRF 来源校验拦截",
      content: {
        "application/json": {
          schema: ForbiddenResponse.content["application/json"].schema,
          example: { code: 403, message: "Account is disabled" },
        },
      },
    },
    422: ValidationErrorResponse,
    429: TooManyRequestsResponse,
    500: InternalErrorResponse,
    503: ServiceUnavailableResponse,
  },
});

export const createRegistration = createRoute({
  method: "post",
  path: "/auth/registrations",
  tags: ["认证与会话"],
  summary: "自助注册新账号",
  description:
    "创建普通角色（common）新账号。开发环境默认允许公开注册，生产环境需显式配置 ALLOW_PUBLIC_REGISTRATION=true 才会开启。",
  security: [],
  request: {
    body: {
      required: true,
      description: "注册账号参数",
      content: {
        "application/json": {
          schema: CreateRegistrationBodySchema,
          example: {
            username: "alice",
            email: "alice@company.com",
            password: "AlicePass#2026",
            confirmPassword: "AlicePass#2026",
          },
        },
      },
    },
  },
  responses: {
    201: {
      description: "账号注册成功",
      content: {
        "application/json": {
          schema: RegistrationResponseSchema,
          example: { data: { id: 18 } },
        },
      },
    },
    400: BadRequestResponse,
    403: {
      description: "当前环境已关闭公开注册",
      content: {
        "application/json": {
          schema: ForbiddenResponse.content["application/json"].schema,
          example: { code: 403, message: "Public registration is disabled" },
        },
      },
    },
    409: {
      description: "用户名已被占用",
      content: {
        "application/json": {
          schema: ConflictResponse.content["application/json"].schema,
          example: { code: 409, message: "Username already exists" },
        },
      },
    },
    422: ValidationErrorResponse,
    429: TooManyRequestsResponse,
    500: InternalErrorResponse,
  },
});

export const refreshToken = createRoute({
  method: "post",
  path: "/auth/tokens",
  tags: ["认证与会话"],
  summary: "刷新访问令牌",
  description:
    "使用刷新令牌轮换新的 Bearer 访问令牌与刷新令牌，并同步返回最新角色与权限；浏览器端由 HttpOnly Cookie 自动携带，脚本客户端可在请求体传入 refreshToken。",
  security: [],
  request: {
    body: {
      required: true,
      description: "刷新令牌请求体（浏览器携带 Cookie 时可传空对象 {}）",
      content: {
        "application/json": {
          schema: RefreshTokenBodySchema,
          example: {
            refreshToken: "rft_9kL3mN8pQ2vX5zW1cB7nF4jH6sD0aY",
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: "令牌轮换成功",
      content: {
        "application/json": {
          schema: RefreshTokenResponseSchema,
          example: SESSION_EXAMPLE,
        },
      },
    },
    400: {
      description: "缺少刷新令牌或请求体格式错误",
      content: {
        "application/json": {
          schema: BadRequestResponse.content["application/json"].schema,
          example: { code: 400, message: "Refresh token is required" },
        },
      },
    },
    401: {
      description: "刷新令牌失效、会话已被强退或账号已停用",
      content: {
        "application/json": {
          schema: UnauthorizedResponse.content["application/json"].schema,
          example: { code: 401, message: "Session expired, please sign in again" },
        },
      },
    },
    403: {
      description: "使用 Cookie 刷新时未通过来源或 JSON Content-Type 校验",
      content: {
        "application/json": {
          schema: ForbiddenResponse.content["application/json"].schema,
          example: {
            code: 403,
            message:
              "JSON Content-Type is required for cookie-authenticated requests",
          },
        },
      },
    },
    422: ValidationErrorResponse,
    429: TooManyRequestsResponse,
    500: InternalErrorResponse,
    503: ServiceUnavailableResponse,
  },
});

export const deleteCurrentSession = createRoute({
  method: "delete",
  path: "/auth/sessions/current",
  tags: ["认证与会话"],
  summary: "退出登录（注销当前会话）",
  description:
    "吊销当前 Bearer 访问令牌对应的 Better Auth 会话、在线用户记录与 Redis 凭据，并清理浏览器刷新令牌 Cookie。",
  responses: {
    204: { description: "当前会话已注销（无响应体）" },
    401: UnauthorizedResponse,
    500: InternalErrorResponse,
  },
});
