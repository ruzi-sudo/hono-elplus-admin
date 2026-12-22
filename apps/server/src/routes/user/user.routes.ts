import { createRoute } from "@hono/zod-openapi";
import { z } from "@hono/zod-openapi";
import { ListUsersQuerySchema } from "./user.schemas";
import { ErrorResponseSchema, ForbiddenResponse } from "../../common/schemas";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../../auth";

export const listUsers = createRoute({
  method: "post",
  path: "/user",
  tags: ["user"],
  request: {
    body: { content: { "application/json": { schema: ListUsersQuerySchema } } },
  },
  responses: {
    "200": { description: "用户列表" },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
  },
});
export const createUser = createRoute({
  method: "post",
  path: "/user/create",
  tags: ["user"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            username: z.string().min(2).max(64),
            password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
            email: z.string().email().max(128).or(z.literal("")),
            status: z.coerce.number().int().min(0).max(1).optional(),
            roleIds: z.array(z.number()).optional(),
            remark: z.string().optional(),
          }),
        },
      },
    },
  },
  responses: {
    "200": { description: "创建成功" },
    "400": {
      description: "参数错误或用户名已存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
  },
});

export const listAllRoles = createRoute({
  method: "get",
  path: "/list-all-role",
  tags: ["user"],
  responses: {
    "200": { description: "所有角色列表" },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
  },
});

export const listRoleIds = createRoute({
  method: "post",
  path: "/list-role-ids",
  tags: ["user"],
  request: {
    body: {
      content: {
        "application/json": { schema: z.object({ userId: z.number() }) },
      },
    },
  },
  responses: {
    "200": { description: "用户的角色ID列表" },
    "400": {
      description: "参数错误",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
  },
});

export const updateUser = createRoute({
  method: "post",
  path: "/user/update",
  tags: ["user"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            id: z.number(),
            username: z.string().min(2).max(64).optional(),
            email: z.string().email().max(128).or(z.literal("")).optional(),
            status: z.coerce.number().int().min(0).max(1).optional(),
            roleIds: z.array(z.number()).optional(),
            remark: z.string().optional(),
          }),
        },
      },
    },
  },
  responses: {
    "200": { description: "修改成功" },
    "400": {
      description: "参数错误或用户名已存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "用户不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const deleteUser = createRoute({
  method: "post",
  path: "/user/delete",
  tags: ["user"],
  request: {
    body: {
      content: { "application/json": { schema: z.object({ id: z.number() }) } },
    },
  },
  responses: {
    "200": { description: "删除成功" },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "用户不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const batchDeleteUser = createRoute({
  method: "post",
  path: "/user/batch-delete",
  tags: ["user"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({ ids: z.array(z.number().int().positive()).max(100) }),
        },
      },
    },
  },
  responses: {
    "200": { description: "批量删除成功" },
    "400": {
      description: "参数错误",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "用户不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const resetPassword = createRoute({
  method: "post",
  path: "/user/reset-password",
  tags: ["user"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            id: z.number(),
            password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
          }),
        },
      },
    },
  },
  responses: {
    "200": { description: "重置成功" },
    "400": {
      description: "参数错误",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "用户不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});
