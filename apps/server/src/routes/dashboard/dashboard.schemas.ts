import { z } from "@hono/zod-openapi";
import {
  isStrongPassword,
  PASSWORD_LEGACY_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_MESSAGE,
} from "../../auth";
import { toMarkdownEnumTable } from "../../common/openapi-helpers";
import { createDataResponseSchema } from "../../common/schemas";

const PROFILE_STATUS_DESC = toMarkdownEnumTable("账号状态", [
  { value: 0, label: "停用" },
  { value: 1, label: "启用" },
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
    email: z
      .string()
      .trim()
      .email()
      .max(128)
      .or(z.literal(""))
      .optional()
      .openapi({
        description: "更新后的联系邮箱（可置空）",
        example: "operator@company.com",
      }),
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

export const DashboardCardsResponseSchema = createDataResponseSchema(
  z.array(DashboardCardSchema),
);
export const MapPointsResponseSchema = createDataResponseSchema(
  z.array(MapPointSchema),
);
export const ProfileResponseSchema = createDataResponseSchema(ProfileSchema);
