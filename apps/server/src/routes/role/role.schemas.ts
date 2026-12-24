import { z } from "@hono/zod-openapi";
import { toMarkdownEnumTable } from "../../common/openapi-helpers";
import {
  createDataResponseSchema,
  createPaginatedResponseSchema,
  IdDataSchema,
  optionalIntQuery,
  PaginationQueryFields,
  positiveIntParam,
} from "../../common/schemas";

const ROLE_STATUS_DESC = toMarkdownEnumTable("角色状态", [
  { value: 0, label: "停用" },
  { value: 1, label: "启用" },
]);

const API_PERM_STATUS_DESC = toMarkdownEnumTable("接口权限状态", [
  { value: 0, label: "停用" },
  { value: 1, label: "启用" },
]);

const HTTP_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
] as const;

const HTTP_METHOD_DESC = toMarkdownEnumTable("HTTP 请求方法", [
  { value: "GET", label: "查询资源" },
  { value: "POST", label: "创建资源" },
  { value: "PUT", label: "全量更新或替换" },
  { value: "PATCH", label: "局部更新资源" },
  { value: "DELETE", label: "删除资源" },
  { value: "HEAD", label: "查询响应头" },
  { value: "OPTIONS", label: "预检请求" },
]);

export const RoleIdParamSchema = positiveIntParam("目标角色 ID", 2);
export const ApiPermissionIdParamSchema = positiveIntParam(
  "目标接口权限 ID",
  10,
);

export const ListRolesQuerySchema = z
  .object({
    name: z
      .string()
      .trim()
      .max(64)
      .optional()
      .openapi({ description: "按角色名称模糊筛选", example: "普通角色" }),
    code: z
      .string()
      .trim()
      .max(255)
      .optional()
      .openapi({
        description: "按角色编码筛选（支持逗号分隔多值）",
        example: "common",
      }),
    status: optionalIntQuery(ROLE_STATUS_DESC, { min: 0, max: 1, example: 1 }),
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
  .openapi({ description: "分页查询角色列表参数" });

export const CreateRoleBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .openapi({ description: "角色显示名称", example: "运营专员" }),
    code: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .openapi({ description: "唯一角色标识编码", example: "ops_member" }),
    status: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({ type: "integer", description: ROLE_STATUS_DESC, example: 1 }),
    remark: z
      .string()
      .max(255)
      .optional()
      .openapi({ description: "角色备注说明", example: "负责日常运营数据查看" }),
  })
  .openapi({ description: "新增角色请求体" });

export const UpdateRoleBodySchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .optional()
      .openapi({ description: "更新后的角色显示名称", example: "运营主管" }),
    code: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .optional()
      .openapi({ description: "更新后的角色编码", example: "ops_lead" }),
    status: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({ type: "integer", description: ROLE_STATUS_DESC, example: 1 }),
    remark: z
      .string()
      .max(255)
      .optional()
      .openapi({ description: "更新后的角色备注", example: "负责团队运营审核" }),
  })
  .openapi({ description: "更新角色请求体" });

export const SaveRoleMenusBodySchema = z
  .object({
    menuIds: z
      .array(z.number().int().positive())
      .max(5000)
      .openapi({
        description: "授权给该角色的菜单与按钮 ID 列表",
        example: [1, 2, 100],
      }),
    homePageId: z
      .number()
      .int()
      .positive()
      .nullable()
      .openapi({
        description: "角色默认首页菜单 ID（须位于已授权启用页面中，null 表示清除）",
        example: 2,
      }),
  })
  .openapi({ description: "保存角色菜单权限与默认首页请求体" });

export const SaveRoleApiPermissionsBodySchema = z
  .object({
    apiPermissionIds: z
      .array(z.number().int().positive())
      .max(5000)
      .openapi({
        description: "授权给该角色的接口权限 ID 列表",
        example: [1, 2, 15],
      }),
  })
  .openapi({ description: "保存角色接口权限请求体" });

const HttpMethodSchema = z
  .preprocess(
    (value) => (typeof value === "string" ? value.trim().toUpperCase() : value),
    z.enum(HTTP_METHODS),
  )
  .openapi({ description: HTTP_METHOD_DESC, example: "GET" });

const OptionalHttpMethodSchema = z
  .preprocess(
    (value) =>
      value === undefined
        ? undefined
        : typeof value === "string"
          ? value.trim().toUpperCase()
          : value,
    z.enum(HTTP_METHODS).optional(),
  )
  .openapi({ description: HTTP_METHOD_DESC, example: "PATCH" });

export const CreateApiPermissionBodySchema = z
  .object({
    code: z.string().trim().min(1).max(128).openapi({
      description: "唯一接口权限编码",
      example: "api:report:list",
    }),
    name: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .openapi({ description: "接口权限名称", example: "查询运营报表" }),
    module: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .openapi({ description: "所属业务模块名称", example: "报表中心" }),
    method: HttpMethodSchema,
    path: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .regex(/^\/[^\s]*$/, "Path must start with / and have no spaces")
      .openapi({
        description: "归一化后的路由路径（不含 /api/v1 前缀）",
        example: "/reports/:id",
      }),
    description: z
      .string()
      .max(255)
      .optional()
      .openapi({ description: "接口用途补充说明", example: "按报表 ID 查看汇总" }),
    sort: z.coerce
      .number()
      .int()
      .optional()
      .openapi({ type: "integer", description: "模块内展示排序号", example: 10 }),
    status: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({
        type: "integer",
        description: API_PERM_STATUS_DESC,
        example: 1,
      }),
  })
  .openapi({ description: "新增接口权限定义请求体" });

export const UpdateApiPermissionBodySchema = z
  .object({
    code: z.string().trim().min(1).max(128).optional().openapi({
      description: "更新后的接口权限编码",
      example: "api:report:detail",
    }),
    name: z
      .string()
      .trim()
      .min(1)
      .max(128)
      .optional()
      .openapi({ description: "更新后的接口权限名称", example: "查询报表详情" }),
    module: z
      .string()
      .trim()
      .min(1)
      .max(64)
      .optional()
      .openapi({ description: "更新后的所属模块名称", example: "报表中心" }),
    method: OptionalHttpMethodSchema,
    path: z
      .string()
      .trim()
      .min(1)
      .max(255)
      .regex(/^\/[^\s]*$/, "Path must start with / and have no spaces")
      .optional()
      .openapi({
        description: "更新后的归一化路由路径（已分配角色时禁止修改）",
        example: "/reports/:id",
      }),
    description: z
      .string()
      .max(255)
      .optional()
      .openapi({ description: "更新后的补充说明", example: "查看单条报表明细" }),
    sort: z.coerce
      .number()
      .int()
      .optional()
      .openapi({ type: "integer", description: "更新后的展示排序号", example: 15 }),
    status: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({
        type: "integer",
        description: API_PERM_STATUS_DESC,
        example: 1,
      }),
  })
  .openapi({ description: "更新接口权限定义请求体" });

export const RoleItemSchema = z
  .object({
    id: z
      .number()
      .int()
      .positive()
      .openapi({ description: "角色 ID", example: 2 }),
    name: z.string().openapi({ description: "角色显示名称", example: "普通角色" }),
    code: z.string().openapi({ description: "唯一角色编码", example: "common" }),
    status: z
      .number()
      .int()
      .openapi({ description: ROLE_STATUS_DESC, example: 1 }),
    remark: z
      .string()
      .openapi({ description: "角色说明", example: "普通角色，拥有有限权限" }),
    createdAt: z.string().openapi({
      description: "创建时间（ISO 8601 UTC）",
      example: "2026-12-24T08:00:00.000Z",
    }),
    updatedAt: z.string().openapi({
      description: "最后更新时间（ISO 8601 UTC）",
      example: "2026-12-24T08:00:00.000Z",
    }),
  })
  .openapi({ description: "角色信息条目" });

export const RoleOptionSchema = z
  .object({
    id: z
      .number()
      .int()
      .positive()
      .openapi({ description: "角色 ID", example: 2 }),
    name: z.string().openapi({ description: "角色名称", example: "普通角色" }),
  })
  .openapi({ description: "可分配角色下拉选项" });

export const ApiPermissionRoleSchema = z
  .object({
    id: z
      .number()
      .int()
      .positive()
      .openapi({ description: "角色 ID", example: 2 }),
    name: z.string().openapi({ description: "角色名称", example: "普通角色" }),
    code: z.string().openapi({ description: "角色编码", example: "common" }),
    status: z
      .number()
      .int()
      .openapi({ description: ROLE_STATUS_DESC, example: 1 }),
  })
  .openapi({ description: "接口授权页可选角色条目" });

export const ApiPermissionItemSchema = z
  .object({
    id: z
      .number()
      .int()
      .positive()
      .openapi({ description: "接口权限 ID", example: 10 }),
    code: z
      .string()
      .openapi({ description: "接口权限编码", example: "api:user:list" }),
    name: z
      .string()
      .openapi({ description: "接口权限名称", example: "查询用户" }),
    module: z
      .string()
      .openapi({ description: "所属模块名称", example: "用户管理" }),
    method: z
      .string()
      .openapi({ description: HTTP_METHOD_DESC, example: "GET" }),
    path: z
      .string()
      .openapi({ description: "归一化接口路径", example: "/users" }),
    description: z.string().nullable().openapi({
      description: "接口权限补充说明",
      example: "分页查询系统用户列表",
    }),
    sort: z
      .number()
      .int()
      .nullable()
      .openapi({ description: "展示排序号", example: 10 }),
    status: z
      .number()
      .int()
      .nullable()
      .openapi({ description: API_PERM_STATUS_DESC, example: 1 }),
    assignable: z.boolean().openapi({
      description: "当前操作人是否有权将该接口分配给下级角色",
      example: true,
    }),
  })
  .openapi({ description: "接口权限目录条目" });

export const RoleMenuGrantsSchema = z
  .object({
    menuIds: z
      .array(z.number().int().positive())
      .openapi({ description: "已授权菜单与按钮 ID 列表", example: [1, 2] }),
    homePageId: z
      .number()
      .int()
      .positive()
      .nullable()
      .openapi({ description: "角色默认首页菜单 ID", example: 2 }),
  })
  .openapi({ description: "角色菜单权限与默认首页配置" });

export const RoleApiPermissionGrantsSchema = z
  .object({
    apiPermissionIds: z.array(z.number().int().positive()).openapi({
      description: "已授权接口权限 ID 列表",
      example: [1, 2, 10],
    }),
  })
  .openapi({ description: "角色已授权接口 ID 集合" });

export const ListRolesResponseSchema =
  createPaginatedResponseSchema(RoleItemSchema);
export const RoleDetailResponseSchema = createDataResponseSchema(RoleItemSchema);
export const CreateRoleResponseSchema = createDataResponseSchema(IdDataSchema);
export const RoleOptionsResponseSchema = createDataResponseSchema(
  z.array(RoleOptionSchema),
);
export const RoleMenusResponseSchema =
  createDataResponseSchema(RoleMenuGrantsSchema);
export const RoleApiPermissionsResponseSchema = createDataResponseSchema(
  RoleApiPermissionGrantsSchema,
);
export const ApiPermissionsListResponseSchema = createDataResponseSchema(
  z.array(ApiPermissionItemSchema),
);
export const ApiPermissionRolesResponseSchema = createDataResponseSchema(
  z.array(ApiPermissionRoleSchema),
);
export const CreateApiPermissionResponseSchema =
  createDataResponseSchema(IdDataSchema);
export const ApiPermissionDetailResponseSchema = createDataResponseSchema(
  ApiPermissionItemSchema.omit({ assignable: true }),
);
