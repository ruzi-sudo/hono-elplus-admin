import { createRoute } from "@hono/zod-openapi";
import {
  BadRequestResponse,
  ConflictResponse,
  ForbiddenResponse,
  InternalErrorResponse,
  NotFoundResponse,
  ServiceUnavailableResponse,
  TooManyRequestsResponse,
  UnauthorizedResponse,
  ValidationErrorResponse,
} from "../../common/schemas";
import {
  ChangeProfilePasswordBodySchema,
  DashboardCardsResponseSchema,
  DisableTwoFactorBodySchema,
  EnableTwoFactorBodySchema,
  MapPointsResponseSchema,
  ProfileResponseSchema,
  RegenerateRecoveryCodesBodySchema,
  SetupTwoFactorBodySchema,
  TwoFactorEnableResponseSchema,
  TwoFactorRecoveryCodesResponseSchema,
  TwoFactorSetupResponseSchema,
  TwoFactorStatusResponseSchema,
  UpdateProfileBodySchema,
} from "./dashboard.schemas";

const PROFILE_EXAMPLE = {
  id: 1,
  username: "admin",
  email: "admin@pureadmin.cn",
  status: 1,
  twoFactorEnabled: 0,
  twoFactorConfirmedAt: null,
  twoFactorRecoveryCodesRemaining: 0,
  remark: "系统管理员",
  roleId: 1,
  roleCode: "admin",
  roleName: "超级管理员",
  description: "系统管理员",
};

export const listDashboardCards = createRoute({
  method: "get",
  path: "/dashboard/cards",
  tags: ["仪表盘与个人中心"],
  summary: "获取首页服务卡片列表",
  description: "返回首页仪表盘展示的服务卡片目录数据。",
  responses: {
    200: {
      description: "服务卡片列表查询成功",
      content: {
        "application/json": {
          schema: DashboardCardsResponseSchema,
          example: {
            data: [
              {
                index: 1,
                isSetup: true,
                type: 1,
                banner: "https://cdn.example.com/cards/auth.png",
                name: "身份认证中心",
                description: "提供统一的账号认证与会话管理能力",
              },
            ],
          },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const listMapPoints = createRoute({
  method: "get",
  path: "/dashboard/map-points",
  tags: ["仪表盘与个人中心"],
  summary: "获取首页地图点位数据",
  description: "返回首页地图组件所需的实时地理坐标与航向点位数据。",
  responses: {
    200: {
      description: "地图点位查询成功",
      content: {
        "application/json": {
          schema: MapPointsResponseSchema,
          example: {
            data: [
              {
                plateNumber: "粤B·88210",
                driver: "张伟",
                orientation: 120,
                lng: 114.0579,
                lat: 22.5431,
              },
            ],
          },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const getProfile = createRoute({
  method: "get",
  path: "/profile",
  tags: ["仪表盘与个人中心"],
  summary: "获取当前用户个人信息",
  description: "查询当前已登录账号的个人资料与唯一绑定角色信息。",
  responses: {
    200: {
      description: "个人信息查询成功",
      content: {
        "application/json": {
          schema: ProfileResponseSchema,
          example: { data: PROFILE_EXAMPLE },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    500: InternalErrorResponse,
  },
});

export const updateProfile = createRoute({
  method: "patch",
  path: "/profile",
  tags: ["仪表盘与个人中心"],
  summary: "更新当前用户个人信息",
  description: "修改当前登录用户的用户名、联系邮箱或个人备注。",
  request: {
    body: {
      required: true,
      description: "个人资料更新参数",
      content: {
        "application/json": {
          schema: UpdateProfileBodySchema,
          example: {
            username: "operator",
            email: "operator@company.com",
            remark: "平台运维负责人",
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: "个人信息更新成功",
      content: {
        "application/json": {
          schema: ProfileResponseSchema,
          example: { data: PROFILE_EXAMPLE },
        },
      },
    },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const changeProfilePassword = createRoute({
  method: "put",
  path: "/profile/password",
  tags: ["仪表盘与个人中心"],
  summary: "修改当前用户密码",
  description:
    "校验旧密码并更新为符合强口令规则的新密码；受用户与 IP 双维限流保护，改密成功后将立即吊销该账号全部在线与休眠会话并清除刷新 Cookie。",
  request: {
    body: {
      required: true,
      description: "个人改密参数",
      content: {
        "application/json": {
          schema: ChangeProfilePasswordBodySchema,
          example: {
            currentPassword: "OldPass#2026",
            password: "NewStrongPass#2026",
          },
        },
      },
    },
  },
  responses: {
    204: { description: "密码修改成功并已吊销全部旧会话（无响应体）" },
    400: {
      description: "当前旧密码错误或新密码不符合复杂度规则",
      content: {
        "application/json": {
          schema: BadRequestResponse.content["application/json"].schema,
          example: { code: 400, message: "Current password is incorrect" },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    429: TooManyRequestsResponse,
    500: InternalErrorResponse,
  },
});

export const getProfileTwoFactor = createRoute({
  method: "get",
  path: "/profile/two-factor",
  tags: ["仪表盘与个人中心"],
  summary: "查询当前用户 2FA 状态",
  description:
    "返回当前账号是否已启用双因素认证、启用完成时间及剩余可用恢复码数量，绝不返回密钥或恢复码内容。",
  responses: {
    200: {
      description: "2FA 状态查询成功",
      content: {
        "application/json": {
          schema: TwoFactorStatusResponseSchema,
          example: {
            data: {
              enabled: true,
              configured: true,
              confirmedAt: "2026-12-25T12:30:00.000Z",
              recoveryCodesRemaining: 8,
            },
          },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    500: InternalErrorResponse,
  },
});

export const setupProfileTwoFactor = createRoute({
  method: "post",
  path: "/profile/two-factor/setup",
  tags: ["仪表盘与个人中心"],
  summary: "初始化当前用户 2FA 绑定",
  description:
    "校验当前密码后生成待确认的 TOTP 密钥与 otpauth 二维码链接（暂存 Redis 10 分钟），未完成验证码确认前不会生效。",
  request: {
    body: {
      required: true,
      description: "初始化 2FA 身份验证参数",
      content: {
        "application/json": {
          schema: SetupTwoFactorBodySchema,
          example: { currentPassword: "StrongPass#2026" },
        },
      },
    },
  },
  responses: {
    200: {
      description: "待确认 2FA 密钥生成成功",
      content: {
        "application/json": {
          schema: TwoFactorSetupResponseSchema,
          example: {
            data: {
              secret: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
              otpauthUrl:
                "otpauth://totp/HonoElplusAdmin:operator?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=HonoElplusAdmin&algorithm=SHA1&digits=6&period=30",
              issuer: "HonoElplusAdmin",
              accountName: "operator",
              expiresIn: 600,
            },
          },
        },
      },
    },
    400: {
      description: "当前密码错误",
      content: {
        "application/json": {
          schema: BadRequestResponse.content["application/json"].schema,
          example: { code: 400, message: "Current password is incorrect" },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: {
      description: "当前账号已启用 2FA",
      content: {
        "application/json": {
          schema: ConflictResponse.content["application/json"].schema,
          example: {
            code: 409,
            message: "Two-factor authentication is already enabled",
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

export const enableProfileTwoFactor = createRoute({
  method: "post",
  path: "/profile/two-factor/enable",
  tags: ["仪表盘与个人中心"],
  summary: "验证动态码并正式启用 2FA",
  description:
    "校验验证器生成的 6 位动态码后加密持久化密钥、正式开启 2FA，并一次性返回 8 组明文恢复码。",
  request: {
    body: {
      required: true,
      description: "6 位 TOTP 验证码参数",
      content: {
        "application/json": {
          schema: EnableTwoFactorBodySchema,
          example: { totpCode: "482913" },
        },
      },
    },
  },
  responses: {
    200: {
      description: "2FA 启用成功并返回一次性恢复码",
      content: {
        "application/json": {
          schema: TwoFactorEnableResponseSchema,
          example: {
            data: {
              enabled: true,
              confirmedAt: "2026-12-25T12:30:00.000Z",
              backupCodes: ["A7K9-M2P4", "C3N8-R5T2"],
            },
          },
        },
      },
    },
    400: {
      description: "绑定会话已过期或 6 位验证码错误",
      content: {
        "application/json": {
          schema: BadRequestResponse.content["application/json"].schema,
          example: { code: 400, message: "Invalid or expired verification code" },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: {
      description: "当前账号已启用 2FA",
      content: {
        "application/json": {
          schema: ConflictResponse.content["application/json"].schema,
          example: {
            code: 409,
            message: "Two-factor authentication is already enabled",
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

export const disableProfileTwoFactor = createRoute({
  method: "post",
  path: "/profile/two-factor/disable",
  tags: ["仪表盘与个人中心"],
  summary: "关闭当前用户 2FA",
  description:
    "校验当前密码与 6 位动态码（或恢复码）后关闭双因素认证，并彻底清除加密密钥与恢复码记录。",
  request: {
    body: {
      required: true,
      description: "关闭 2FA 验证参数",
      content: {
        "application/json": {
          schema: DisableTwoFactorBodySchema,
          example: {
            currentPassword: "StrongPass#2026",
            twoFactorCode: "482913",
          },
        },
      },
    },
  },
  responses: {
    204: { description: "2FA 已关闭（无响应体）" },
    400: {
      description: "未启用 2FA、密码错误或验证码错误",
      content: {
        "application/json": {
          schema: BadRequestResponse.content["application/json"].schema,
          example: {
            code: 400,
            message: "Invalid or expired two-factor verification code",
          },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    429: TooManyRequestsResponse,
    500: InternalErrorResponse,
    503: ServiceUnavailableResponse,
  },
});

export const regenerateProfileRecoveryCodes = createRoute({
  method: "post",
  path: "/profile/two-factor/recovery-codes",
  tags: ["仪表盘与个人中心"],
  summary: "重新生成 2FA 恢复码",
  description:
    "校验当前密码与 6 位 TOTP 动态码后签发 8 组全新恢复码并立即作废全部旧恢复码（仅本次展示）。",
  request: {
    body: {
      required: true,
      description: "重置恢复码身份校验参数",
      content: {
        "application/json": {
          schema: RegenerateRecoveryCodesBodySchema,
          example: {
            currentPassword: "StrongPass#2026",
            totpCode: "482913",
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: "新恢复码生成成功",
      content: {
        "application/json": {
          schema: TwoFactorRecoveryCodesResponseSchema,
          example: {
            data: {
              backupCodes: ["B4C7-D9E2", "F6G3-H8J5"],
            },
          },
        },
      },
    },
    400: {
      description: "未启用 2FA、密码错误或 6 位验证码错误",
      content: {
        "application/json": {
          schema: BadRequestResponse.content["application/json"].schema,
          example: {
            code: 400,
            message: "Invalid or expired two-factor verification code",
          },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    429: TooManyRequestsResponse,
    500: InternalErrorResponse,
    503: ServiceUnavailableResponse,
  },
});
