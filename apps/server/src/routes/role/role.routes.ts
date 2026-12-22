import { createRoute, z } from "@hono/zod-openapi";
import {
  CreateApiPermissionSchema,
  ListRolesQuerySchema,
  RoleMenuIdsSchema,
  SaveRoleMenuSchema,
  SaveRoleApiPermissionsSchema,
  UpdateApiPermissionSchema,
} from "./role.schemas";
import { ErrorResponseSchema, ForbiddenResponse } from "../../common/schemas";

export const listRoles = createRoute({
  method: "post",
  path: "/role",
  tags: ["role"],
  request: {
    body: { content: { "application/json": { schema: ListRolesQuerySchema } } },
  },
  responses: {
    "200": { description: "角色列表" },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
  },
});

export const createRole = createRoute({
  method: "post",
  path: "/role/create",
  tags: ["role"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            name: z.string().min(1).max(64),
            code: z.string().min(1).max(64),
            status: z.coerce.number().int().min(0).max(1).optional(),
            remark: z.string().optional(),
          }),
        },
      },
    },
  },
  responses: {
    "200": { description: "创建成功" },
    "400": {
      description: "参数错误或角色标识已存在/为系统保留值",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
  },
});

export const updateRole = createRoute({
  method: "post",
  path: "/role/update",
  tags: ["role"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            id: z.number(),
            name: z.string().min(1).max(64).optional(),
            code: z.string().min(1).max(64).optional(),
            status: z.coerce.number().int().min(0).max(1).optional(),
            remark: z.string().optional(),
          }),
        },
      },
    },
  },
  responses: {
    "200": { description: "修改成功" },
    "400": {
      description: "参数错误、内置角色不允许修改或角色标识冲突",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "角色不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const deleteRole = createRoute({
  method: "post",
  path: "/role/delete",
  tags: ["role"],
  request: {
    body: {
      content: { "application/json": { schema: z.object({ id: z.number() }) } },
    },
  },
  responses: {
    "200": { description: "删除成功" },
    "400": {
      description: "内置角色不允许删除或参数错误",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "角色不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const saveRoleMenu = createRoute({
  method: "post",
  path: "/role/save-menu",
  tags: ["role"],
  request: {
    body: { content: { "application/json": { schema: SaveRoleMenuSchema } } },
  },
  responses: {
    "200": { description: "保存成功" },
    "400": {
      description: "菜单权限或角色首页配置无效",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "角色不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const roleMenu = createRoute({
  method: "post",
  path: "/role-menu",
  tags: ["role"],
  responses: {
    "200": { description: "菜单权限树" },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
  },
});

export const roleMenuIds = createRoute({
  method: "post",
  path: "/role-menu-ids",
  tags: ["role"],
  request: {
    body: { content: { "application/json": { schema: RoleMenuIdsSchema } } },
  },
  responses: {
    "200": { description: "角色已分配的菜单ID" },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "角色不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const listApiPermissions = createRoute({
  method: "get",
  path: "/role-api-permissions",
  tags: ["role"],
  responses: {
    "200": { description: "接口权限列表" },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
  },
});

export const listApiPermissionRoles = createRoute({
  method: "get",
  path: "/role-api-permissions/roles",
  tags: ["role"],
  responses: {
    "200": { description: "接口权限可配置角色列表" },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
  },
});

export const getRoleApiPermissionIds = createRoute({
  method: "post",
  path: "/role-api-permission-ids",
  tags: ["role"],
  request: {
    body: { content: { "application/json": { schema: RoleMenuIdsSchema } } },
  },
  responses: {
    "200": { description: "角色已分配的接口权限ID" },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "角色不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const saveRoleApiPermissions = createRoute({
  method: "post",
  path: "/role/save-api-permissions",
  tags: ["role"],
  request: {
    body: {
      content: {
        "application/json": { schema: SaveRoleApiPermissionsSchema },
      },
    },
  },
  responses: {
    "200": { description: "保存角色接口权限成功" },
    "400": {
      description: "接口权限ID无效",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "角色不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const createApiPermission = createRoute({
  method: "post",
  path: "/role-api-permissions/create",
  tags: ["role"],
  request: {
    body: {
      content: { "application/json": { schema: CreateApiPermissionSchema } },
    },
  },
  responses: {
    "200": { description: "创建接口权限成功" },
    "400": {
      description: "参数错误或接口编码/方法路径已存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
  },
});

export const updateApiPermission = createRoute({
  method: "post",
  path: "/role-api-permissions/update",
  tags: ["role"],
  request: {
    body: {
      content: { "application/json": { schema: UpdateApiPermissionSchema } },
    },
  },
  responses: {
    "200": { description: "更新接口权限成功" },
    "400": {
      description: "参数错误、接口权限不存在或已分配接口不可变更方法路径",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
  },
});
