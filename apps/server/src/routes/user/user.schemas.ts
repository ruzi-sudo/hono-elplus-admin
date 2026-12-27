import { z } from "@hono/zod-openapi";
import {
  isStrongPassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_MESSAGE,
} from "../../auth";
import { MAX_BATCH_DELETE_IDS } from "../../common/constants";
import { toMarkdownEnumTable } from "../../common/openapi-helpers";
import {
  createDataResponseSchema,
  createPaginatedResponseSchema,
  IdDataSchema,
  optionalEmailField,
  optionalIntQuery,
  PaginationQueryFields,
  positiveIntParam,
} from "../../common/schemas";

const ACCOUNT_STATUS_DESC = toMarkdownEnumTable("账号状态", [
  { value: 0, label: "停用" },
  { value: 1, label: "启用" },
]);

const SINGLE_SESSION_DESC = toMarkdownEnumTable("单点登录开关", [
  { value: 0, label: "关闭（允许多设备同时在线）" },
  { value: 1, label: "开启（仅允许单设备在线，新登录驱逐旧会话）" },
]);

const USER_TWO_FACTOR_DESC = toMarkdownEnumTable("2FA 状态", [
  { value: 0, label: "未启用" },
  { value: 1, label: "已启用" },
]);

export const UserIdParamSchema = positiveIntParam("目标用户 ID", 2);

export const ListUsersQuerySchema = z
  .object({
    q: z
      .string()
      .trim()
      .max(100)
      .optional()
      .openapi({
        description: "按用户名或邮箱模糊搜索关键词",
        example: "alice",
      }),
    username: z
      .string()
      .trim()
      .max(64)
      .optional()
      .openapi({ description: "按用户名精确或模糊筛选", example: "alice" }),
    email: z
      .string()
      .trim()
      .max(128)
      .optional()
      .openapi({
        description: "按邮箱地址筛选",
        example: "alice@company.com",
      }),
    status: optionalIntQuery(ACCOUNT_STATUS_DESC, {
      min: 0,
      max: 1,
      example: 1,
    }),
    sort: z
      .string()
      .trim()
      .max(32)
      .optional()
      .openapi({
        description: "排序字段与方向（格式：createdAt,desc）",
        example: "createdAt,desc",
      }),
    ...PaginationQueryFields,
  })
  .openapi({ description: "分页查询用户列表参数" });

export const CreateUserBodySchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .openapi({ description: "唯一登录用户名（2-64 位）", example: "alice" }),
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH)
      .max(PASSWORD_MAX_LENGTH)
      .refine(isStrongPassword, PASSWORD_POLICY_MESSAGE)
      .openapi({
        description: "初始登录密码（8-128 位，至少包含两类字符）",
        example: "AlicePass#2026",
      }),
    email: optionalEmailField(
      "用户联系邮箱（可留空字符串）",
      "alice@company.com",
    ),
    status: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({ type: "integer", description: ACCOUNT_STATUS_DESC, example: 1 }),
    singleSession: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({
        type: "integer",
        description: SINGLE_SESSION_DESC,
        example: 0,
      }),
    twoFactorEnabled: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({
        type: "integer",
        description: USER_TWO_FACTOR_DESC,
        example: 0,
      }),
    roleId: z
      .number()
      .int()
      .positive()
      .nullable()
      .optional()
      .openapi({ description: "分配的唯一角色 ID（null 表示未分配）", example: 2 }),
    remark: z
      .string()
      .max(255)
      .optional()
      .openapi({ description: "用户备注说明", example: "运营部门成员" }),
  })
  .openapi({ description: "新增用户请求体" });

export const UpdateUserBodySchema = z
  .object({
    username: z
      .string()
      .trim()
      .min(2)
      .max(64)
      .optional()
      .openapi({ description: "更新后的用户名", example: "alice_ops" }),
    email: optionalEmailField(
      "更新后的联系邮箱（可留空字符串清空）",
      "alice.ops@company.com",
    ),
    status: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({ type: "integer", description: ACCOUNT_STATUS_DESC, example: 1 }),
    singleSession: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({
        type: "integer",
        description: SINGLE_SESSION_DESC,
        example: 1,
      }),
    twoFactorEnabled: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({
        type: "integer",
        description: USER_TWO_FACTOR_DESC,
        example: 1,
      }),
    roleId: z
      .number()
      .int()
      .positive()
      .nullable()
      .optional()
      .openapi({ description: "更新后的唯一角色 ID", example: 2 }),
    remark: z
      .string()
      .max(255)
      .optional()
      .openapi({ description: "更新后的用户备注", example: "启用单端登录" }),
  })
  .openapi({ description: "更新用户信息请求体" });

export const BatchDeleteUsersBodySchema = z
  .object({
    ids: z
      .array(z.number().int().positive())
      .max(MAX_BATCH_DELETE_IDS)
      .openapi({
        description: `待批量删除的用户 ID 列表（最多 ${MAX_BATCH_DELETE_IDS} 条）`,
        example: [12, 13],
      }),
  })
  .openapi({ description: "批量删除用户请求体" });

export const ResetUserPasswordBodySchema = z
  .object({
    password: z
      .string()
      .min(PASSWORD_MIN_LENGTH)
      .max(PASSWORD_MAX_LENGTH)
      .refine(isStrongPassword, PASSWORD_POLICY_MESSAGE)
      .openapi({
        description: "重置后的新密码（8-128 位，至少包含两类字符）",
        example: "ResetPass#2026",
      }),
  })
  .openapi({ description: "管理员重置用户密码请求体" });

export const UserItemSchema = z
  .object({
    id: z
      .number()
      .int()
      .positive()
      .openapi({ description: "用户 ID", example: 2 }),
    username: z
      .string()
      .openapi({ description: "登录用户名", example: "common" }),
    email: z
      .string()
      .openapi({ description: "联系邮箱", example: "common@pureadmin.cn" }),
    status: z
      .number()
      .int()
      .openapi({ description: ACCOUNT_STATUS_DESC, example: 1 }),
    singleSession: z
      .number()
      .int()
      .openapi({ description: SINGLE_SESSION_DESC, example: 0 }),
    twoFactorEnabled: z
      .number()
      .int()
      .openapi({ description: USER_TWO_FACTOR_DESC, example: 0 }),
    twoFactorConfirmedAt: z
      .string()
      .nullable()
      .openapi({
        description: "2FA 完成验证并启用时间（ISO 8601 UTC）",
        example: "2026-12-25T12:30:00.000Z",
      }),
    roleId: z
      .number()
      .int()
      .positive()
      .nullable()
      .openapi({ description: "已分配唯一角色 ID", example: 2 }),
    roleCode: z
      .string()
      .openapi({ description: "已分配角色编码", example: "common" }),
    roleName: z
      .string()
      .openapi({ description: "已分配角色名称", example: "普通角色" }),
    remark: z
      .string()
      .openapi({ description: "用户备注", example: "普通用户" }),
    createdAt: z.string().openapi({
      description: "创建时间（ISO 8601 UTC）",
      example: "2026-12-24T08:00:00.000Z",
    }),
  })
  .openapi({ description: "用户信息条目" });

export const ListUsersResponseSchema =
  createPaginatedResponseSchema(UserItemSchema);
export const UserDetailResponseSchema = createDataResponseSchema(UserItemSchema);
export const CreateUserResponseSchema = createDataResponseSchema(IdDataSchema);
