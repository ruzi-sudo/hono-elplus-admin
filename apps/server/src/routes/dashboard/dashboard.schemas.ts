import { z } from "@hono/zod-openapi";
import {
  isStrongPassword,
  PASSWORD_LEGACY_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_MESSAGE,
} from "../../auth";
import { toMarkdownEnumTable } from "../../common/openapi-helpers";
import {
  createDataResponseSchema,
  optionalEmailField,
} from "../../common/schemas";

const PROFILE_STATUS_DESC = toMarkdownEnumTable("账号状态", [
  { value: 0, label: "停用" },
  { value: 1, label: "启用" },
]);

const TWO_FACTOR_ENABLED_DESC = toMarkdownEnumTable("2FA 状态", [
  { value: 0, label: "未启用" },
  { value: 1, label: "已启用" },
]);

export const UpdateProfileBodySchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .optional()
      .openapi({ description: "更新后的用户名", example: "operator" }),
    email: optionalEmailField(
      "更新后的联系邮箱（可留空字符串清空）",
      "operator@company.com",
    ),
    remark: z
      .string()
      .max(255)
      .optional()
      .openapi({ description: "个人简介或备注", example: "平台运维负责人" }),
  })
  .openapi({ description: "更新个人信息请求体" });

export const ChangeProfilePasswordBodySchema = z
  .object({
    currentPassword: z
      .string()
      .min(PASSWORD_LEGACY_MIN_LENGTH)
      .max(PASSWORD_MAX_LENGTH)
      .openapi({ description: "当前账号旧密码", example: "OldPass#2026" }),
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH)
      .max(PASSWORD_MAX_LENGTH)
      .refine(isStrongPassword, PASSWORD_POLICY_MESSAGE)
      .openapi({
        description: "新密码（8-128 位，至少包含两类字符）",
        example: "NewStrongPass#2026",
      }),
  })
  .openapi({ description: "修改当前用户密码请求体" });

export const DashboardCardSchema = z
  .object({
    index: z
      .number()
      .int()
      .positive()
      .openapi({ description: "服务卡片序号", example: 1 }),
    isSetup: z
      .boolean()
      .openapi({ description: "服务是否已完成启用配置", example: true }),
    type: z
      .number()
      .int()
      .positive()
      .openapi({ description: "服务卡片分类编号", example: 1 }),
    banner: z.string().openapi({
      description: "卡片封面图地址",
      example: "https://cdn.example.com/cards/auth.png",
    }),
    name: z
      .string()
      .openapi({ description: "服务卡片名称", example: "身份认证中心" }),
    description: z.string().openapi({
      description: "服务卡片简介",
      example: "提供统一的账号认证与会话管理能力",
    }),
  })
  .openapi({ description: "首页服务卡片条目" });

export const MapPointSchema = z
  .object({
    plateNumber: z
      .string()
      .openapi({ description: "终端或车辆编号", example: "粤B·88210" }),
    driver: z
      .string()
      .openapi({ description: "负责人或驾驶员姓名", example: "张伟" }),
    orientation: z
      .number()
      .int()
      .openapi({ description: "航向角度（0-359 度）", example: 120 }),
    lng: z.number().openapi({ description: "经度坐标", example: 114.0579 }),
    lat: z.number().openapi({ description: "纬度坐标", example: 22.5431 }),
  })
  .openapi({ description: "首页地图点位条目" });

export const ProfileSchema = z
  .object({
    id: z
      .number()
      .int()
      .positive()
      .openapi({ description: "用户 ID", example: 1 }),
    username: z
      .string()
      .openapi({ description: "当前登录用户名", example: "admin" }),
    email: z
      .string()
      .openapi({ description: "联系邮箱", example: "admin@pureadmin.cn" }),
    status: z
      .number()
      .int()
      .openapi({ description: PROFILE_STATUS_DESC, example: 1 }),
    twoFactorEnabled: z
      .number()
      .int()
      .openapi({ description: TWO_FACTOR_ENABLED_DESC, example: 0 }),
    twoFactorConfirmedAt: z
      .string()
      .nullable()
      .openapi({
        description: "2FA 完成验证并启用时间（ISO 8601 UTC）",
        example: "2026-12-25T12:30:00.000Z",
      }),
    twoFactorRecoveryCodesRemaining: z
      .number()
      .int()
      .min(0)
      .openapi({ description: "当前剩余可用 2FA 恢复码数量", example: 8 }),
    remark: z
      .string()
      .openapi({ description: "个人备注", example: "系统管理员" }),
    roleId: z
      .number()
      .int()
      .positive()
      .nullable()
      .openapi({ description: "当前唯一角色 ID", example: 1 }),
    roleCode: z
      .string()
      .openapi({ description: "当前角色编码", example: "admin" }),
    roleName: z
      .string()
      .openapi({ description: "当前角色名称", example: "超级管理员" }),
    description: z
      .string()
      .openapi({ description: "个人简介描述", example: "系统管理员" }),
  })
  .openapi({ description: "当前登录用户个人资料" });

export const SetupTwoFactorBodySchema = z
  .object({
    currentPassword: z
      .string()
      .min(PASSWORD_LEGACY_MIN_LENGTH)
      .max(PASSWORD_MAX_LENGTH)
      .openapi({ description: "当前账号登录密码", example: "StrongPass#2026" }),
  })
  .openapi({ description: "初始化 2FA 绑定请求参数" });

export const EnableTwoFactorBodySchema = z
  .object({
    totpCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Verification code must be 6 digits")
      .openapi({ description: "验证器生成的 6 位动态验证码", example: "482913" }),
  })
  .openapi({ description: "启用 2FA 验证请求参数" });

export const DisableTwoFactorBodySchema = z
  .object({
    currentPassword: z
      .string()
      .min(PASSWORD_LEGACY_MIN_LENGTH)
      .max(PASSWORD_MAX_LENGTH)
      .openapi({ description: "当前账号登录密码", example: "StrongPass#2026" }),
    twoFactorCode: z
      .string()
      .trim()
      .min(6)
      .max(32)
      .openapi({ description: "6 位动态验证码或一次性恢复码", example: "482913" }),
  })
  .openapi({ description: "关闭 2FA 请求参数" });

export const RegenerateRecoveryCodesBodySchema = z
  .object({
    currentPassword: z
      .string()
      .min(PASSWORD_LEGACY_MIN_LENGTH)
      .max(PASSWORD_MAX_LENGTH)
      .openapi({ description: "当前账号登录密码", example: "StrongPass#2026" }),
    totpCode: z
      .string()
      .trim()
      .regex(/^\d{6}$/, "Verification code must be 6 digits")
      .openapi({ description: "验证器生成的 6 位动态验证码", example: "482913" }),
  })
  .openapi({ description: "重新生成 2FA 恢复码请求参数" });

export const TwoFactorStatusSchema = z
  .object({
    enabled: z
      .boolean()
      .openapi({ description: "是否已启用双因素认证", example: true }),
    configured: z
      .boolean()
      .openapi({ description: "是否已完成验证器绑定", example: true }),
    confirmedAt: z
      .string()
      .nullable()
      .openapi({
        description: "完成 2FA 校验启用时间（ISO 8601 UTC）",
        example: "2026-12-25T12:30:00.000Z",
      }),
    recoveryCodesRemaining: z
      .number()
      .int()
      .min(0)
      .openapi({ description: "当前剩余可用恢复码数量", example: 8 }),
  })
  .openapi({ description: "当前用户 2FA 状态" });

export const TwoFactorSetupSchema = z
  .object({
    secret: z
      .string()
      .openapi({
        description: "Base32 格式 TOTP 密钥（手动输入备用）",
        example: "JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP",
      }),
    otpauthUrl: z
      .string()
      .openapi({
        description: "用于生成二维码的 otpauth 标准 URI",
        example:
          "otpauth://totp/HonoElplusAdmin:operator?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=HonoElplusAdmin&algorithm=SHA1&digits=6&period=30",
      }),
    issuer: z
      .string()
      .openapi({ description: "验证器展示的发行方名称", example: "HonoElplusAdmin" }),
    accountName: z
      .string()
      .openapi({ description: "验证器展示的账号名", example: "operator" }),
    expiresIn: z
      .number()
      .int()
      .positive()
      .openapi({ description: "待确认绑定会话有效秒数", example: 600 }),
  })
  .openapi({ description: "初始化 2FA 绑定返回数据" });

export const TwoFactorEnableSchema = z
  .object({
    enabled: z
      .literal(true)
      .openapi({ description: "已正式启用双因素认证", example: true }),
    confirmedAt: z
      .string()
      .openapi({
        description: "启用完成时间（ISO 8601 UTC）",
        example: "2026-12-25T12:30:00.000Z",
      }),
    backupCodes: z.array(z.string()).openapi({
      description: "一次性明文恢复码列表（仅本次展示）",
      example: ["A7K9-M2P4", "C3N8-R5T2"],
    }),
  })
  .openapi({ description: "启用 2FA 成功与恢复码响应" });

export const TwoFactorRecoveryCodesSchema = z
  .object({
    backupCodes: z.array(z.string()).openapi({
      description: "新签发的一次性恢复码列表（仅本次展示）",
      example: ["B4C7-D9E2", "F6G3-H8J5"],
    }),
  })
  .openapi({ description: "新生成的 2FA 恢复码响应" });

export const DashboardCardsResponseSchema = createDataResponseSchema(
  z.array(DashboardCardSchema),
);
export const MapPointsResponseSchema = createDataResponseSchema(
  z.array(MapPointSchema),
);
export const ProfileResponseSchema = createDataResponseSchema(ProfileSchema);
export const TwoFactorStatusResponseSchema = createDataResponseSchema(
  TwoFactorStatusSchema,
);
export const TwoFactorSetupResponseSchema = createDataResponseSchema(
  TwoFactorSetupSchema,
);
export const TwoFactorEnableResponseSchema = createDataResponseSchema(
  TwoFactorEnableSchema,
);
export const TwoFactorRecoveryCodesResponseSchema = createDataResponseSchema(
  TwoFactorRecoveryCodesSchema,
);
