import { createRoute } from "@hono/zod-openapi";
import {
  BadRequestResponse,
  ConflictResponse,
  ForbiddenResponse,
  InternalErrorResponse,
  NotFoundResponse,
  UnauthorizedResponse,
  ValidationErrorResponse,
} from "../../common/schemas";
import {
  BatchDeleteUsersBodySchema,
  CreateUserBodySchema,
  CreateUserResponseSchema,
  ListUsersQuerySchema,
  ListUsersResponseSchema,
  ResetUserPasswordBodySchema,
  UpdateUserBodySchema,
  UserDetailResponseSchema,
  UserIdParamSchema,
} from "./user.schemas";

const USER_ITEM_EXAMPLE = {
  id: 2,
  username: "common",
  email: "common@pureadmin.cn",
  status: 1,
  singleSession: 0,
  twoFactorEnabled: 0,
  twoFactorConfirmedAt: null,
  roleId: 2,
  roleCode: "common",
  roleName: "普通角色",
  remark: "普通用户",
  createdAt: "2026-12-24T08:00:00.000Z",
};

export const listUsers = createRoute({
  method: "get",
  path: "/users",
  tags: ["用户管理"],
  summary: "分页查询用户列表",
  description:
    "支持按关键词、用户名、邮箱、启用状态筛选与服务端排序；非超级管理员仅能查看自己及权限严格低于自身的角色所属用户。",
  request: {
    query: ListUsersQuerySchema,
  },
  responses: {
    200: {
      description: "分页用户列表查询成功",
      content: {
        "application/json": {
          schema: ListUsersResponseSchema,
          example: {
            data: [USER_ITEM_EXAMPLE],
            pagination: {
              page: 1,
              limit: 20,
              total: 1,
              totalPages: 1,
              hasNext: false,
              hasPrev: false,
            },
          },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const getUser = createRoute({
  method: "get",
  path: "/users/{id}",
  tags: ["用户管理"],
  summary: "获取用户详情",
  description:
    "根据用户 ID 查询单个用户的完整信息与角色分配，遵循角色权限隔离范围。",
  request: {
    params: UserIdParamSchema,
  },
  responses: {
    200: {
      description: "用户详情查询成功",
      content: {
        "application/json": {
          schema: UserDetailResponseSchema,
          example: { data: USER_ITEM_EXAMPLE },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const createUser = createRoute({
  method: "post",
  path: "/users",
  tags: ["用户管理"],
  summary: "新增用户",
  description:
    "创建新业务账号并可指定唯一角色、单点登录与 2FA 强制开关，需具备 system-user:add 按钮权限；开启 2FA 时用户将在首次登录时扫码绑定验证器。",
  request: {
    body: {
      required: true,
      description: "新增用户参数",
      content: {
        "application/json": {
          schema: CreateUserBodySchema,
          example: {
            username: "alice",
            password: "AlicePass#2026",
            email: "alice@company.com",
            status: 1,
            singleSession: 0,
            roleId: 2,
            remark: "运营部门成员",
          },
        },
      },
    },
  },
  responses: {
    201: {
      description: "用户创建成功",
      content: {
        "application/json": {
          schema: CreateUserResponseSchema,
          example: { data: { id: 18 } },
        },
      },
    },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    409: ConflictResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const updateUser = createRoute({
  method: "patch",
  path: "/users/{id}",
  tags: ["用户管理"],
  summary: "更新用户信息",
  description:
    "局部更新用户基础信息、启用状态、单点登录、2FA 开关或分配角色；停用用户、变更角色或为其他用户切换 2FA 时自动吊销目标用户全部既有会话。",
  request: {
    params: UserIdParamSchema,
    body: {
      required: true,
      description: "局部更新用户参数",
      content: {
        "application/json": {
          schema: UpdateUserBodySchema,
          example: {
            email: "alice.ops@company.com",
            status: 1,
            singleSession: 1,
            roleId: 2,
            remark: "启用单端登录",
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: "用户信息更新成功",
      content: {
        "application/json": {
          schema: UserDetailResponseSchema,
          example: { data: USER_ITEM_EXAMPLE },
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

export const deleteUser = createRoute({
  method: "delete",
  path: "/users/{id}",
  tags: ["用户管理"],
  summary: "删除单个用户",
  description:
    "删除指定用户及其关联会话凭据，禁止删除当前登录自身账号或受保护内置管理员账号。",
  request: {
    params: UserIdParamSchema,
  },
  responses: {
    204: { description: "用户删除成功（无响应体）" },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const batchDeleteUsers = createRoute({
  method: "delete",
  path: "/users",
  tags: ["用户管理"],
  summary: "批量删除用户",
  description:
    "按 ID 数组批量删除用户并同步清理其全部在线会话；单次最多 100 条，空数组为安全无操作。",
  request: {
    body: {
      required: true,
      description: "待删除的用户 ID 集合",
      content: {
        "application/json": {
          schema: BatchDeleteUsersBodySchema,
          example: { ids: [12, 13] },
        },
      },
    },
  },
  responses: {
    204: { description: "批量删除完成（无响应体）" },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const resetUserPassword = createRoute({
  method: "put",
  path: "/users/{id}/password",
  tags: ["用户管理"],
  summary: "重置指定用户密码",
  description:
    "管理员为目标用户设置新密码并立即吊销目标用户全部在线与休眠会话，需具备 system-user:reset-password 按钮权限。",
  request: {
    params: UserIdParamSchema,
    body: {
      required: true,
      description: "重置密码参数",
      content: {
        "application/json": {
          schema: ResetUserPasswordBodySchema,
          example: { password: "ResetPass#2026" },
        },
      },
    },
  },
  responses: {
    204: { description: "密码重置成功并已吊销目标用户旧会话（无响应体）" },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const resetUserTwoFactor = createRoute({
  method: "delete",
  path: "/users/{id}/two-factor",
  tags: ["用户管理"],
  summary: "重置指定用户 2FA 配置",
  description:
    "管理员强制解绑并关闭目标用户的双因素认证配置，同步吊销目标用户全部在线与休眠会话；禁止对自己调用，需具备 system-user:reset-2fa 按钮权限。",
  request: {
    params: UserIdParamSchema,
  },
  responses: {
    204: { description: "目标用户 2FA 已重置并吊销旧会话（无响应体）" },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});
