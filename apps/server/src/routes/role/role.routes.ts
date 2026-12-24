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
  ApiPermissionDetailResponseSchema,
  ApiPermissionIdParamSchema,
  ApiPermissionRolesResponseSchema,
  ApiPermissionsListResponseSchema,
  CreateApiPermissionBodySchema,
  CreateApiPermissionResponseSchema,
  CreateRoleBodySchema,
  CreateRoleResponseSchema,
  ListRolesQuerySchema,
  ListRolesResponseSchema,
  RoleApiPermissionsResponseSchema,
  RoleDetailResponseSchema,
  RoleIdParamSchema,
  RoleMenusResponseSchema,
  RoleOptionsResponseSchema,
  SaveRoleApiPermissionsBodySchema,
  SaveRoleMenusBodySchema,
  UpdateApiPermissionBodySchema,
  UpdateRoleBodySchema,
} from "./role.schemas";

const ROLE_ITEM_EXAMPLE = {
  id: 2,
  name: "普通角色",
  code: "common",
  status: 1,
  remark: "普通角色，拥有有限权限",
  createdAt: "2026-12-24T08:00:00.000Z",
  updatedAt: "2026-12-24T08:00:00.000Z",
};

const API_PERMISSION_EXAMPLE = {
  id: 10,
  code: "api:user:list",
  name: "查询用户",
  module: "用户管理",
  method: "GET",
  path: "/users",
  description: "分页查询系统用户列表",
  sort: 10,
  status: 1,
};

export const listRoles = createRoute({
  method: "get",
  path: "/roles",
  tags: ["角色管理"],
  summary: "分页查询角色列表",
  description:
    "按名称、编码和状态筛选角色并支持服务端排序；非超级管理员仅可见自身权限严格包含的下级角色。",
  request: {
    query: ListRolesQuerySchema,
  },
  responses: {
    200: {
      description: "分页角色列表查询成功",
      content: {
        "application/json": {
          schema: ListRolesResponseSchema,
          example: {
            data: [ROLE_ITEM_EXAMPLE],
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

export const listRoleOptions = createRoute({
  method: "get",
  path: "/roles/options",
  tags: ["角色管理"],
  summary: "获取可分配角色选项",
  description:
    "用于用户表单角色下拉选择；非超级管理员仅返回内置角色以外且权限严格低于自身的启用角色。",
  responses: {
    200: {
      description: "可选角色列表查询成功",
      content: {
        "application/json": {
          schema: RoleOptionsResponseSchema,
          example: { data: [{ id: 2, name: "普通角色" }] },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const getRole = createRoute({
  method: "get",
  path: "/roles/{id}",
  tags: ["角色管理"],
  summary: "获取角色详情",
  description: "根据角色 ID 查询角色基础信息与状态。",
  request: {
    params: RoleIdParamSchema,
  },
  responses: {
    200: {
      description: "角色详情查询成功",
      content: {
        "application/json": {
          schema: RoleDetailResponseSchema,
          example: { data: ROLE_ITEM_EXAMPLE },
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

export const createRole = createRoute({
  method: "post",
  path: "/roles",
  tags: ["角色管理"],
  summary: "新增角色",
  description: "创建新的业务角色，需具备 system-role:add 按钮权限。",
  request: {
    body: {
      required: true,
      description: "新增角色参数",
      content: {
        "application/json": {
          schema: CreateRoleBodySchema,
          example: {
            name: "运营专员",
            code: "ops_member",
            status: 1,
            remark: "负责日常运营数据查看",
          },
        },
      },
    },
  },
  responses: {
    201: {
      description: "角色创建成功",
      content: {
        "application/json": {
          schema: CreateRoleResponseSchema,
          example: { data: { id: 5 } },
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

export const updateRole = createRoute({
  method: "patch",
  path: "/roles/{id}",
  tags: ["角色管理"],
  summary: "更新角色信息",
  description:
    "局部更新角色名称、编码、状态或备注；内置角色 admin/common 禁止修改核心编码或停用，停用角色时自动吊销该角色名下全部用户会话。",
  request: {
    params: RoleIdParamSchema,
    body: {
      required: true,
      description: "更新角色参数",
      content: {
        "application/json": {
          schema: UpdateRoleBodySchema,
          example: {
            name: "运营主管",
            status: 1,
            remark: "负责团队运营审核",
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: "角色更新成功",
      content: {
        "application/json": {
          schema: RoleDetailResponseSchema,
          example: { data: ROLE_ITEM_EXAMPLE },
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

export const deleteRole = createRoute({
  method: "delete",
  path: "/roles/{id}",
  tags: ["角色管理"],
  summary: "删除角色",
  description:
    "删除指定非内置角色及其关联菜单/接口授权，并同步吊销该角色关联用户的既有会话。",
  request: {
    params: RoleIdParamSchema,
  },
  responses: {
    204: { description: "角色删除成功（无响应体）" },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const getRoleMenus = createRoute({
  method: "get",
  path: "/roles/{id}/menus",
  tags: ["角色管理"],
  summary: "获取角色菜单授权与默认首页",
  description: "查询指定角色已勾选的菜单/按钮 ID 列表以及配置的默认首页 ID。",
  request: {
    params: RoleIdParamSchema,
  },
  responses: {
    200: {
      description: "角色菜单授权查询成功",
      content: {
        "application/json": {
          schema: RoleMenusResponseSchema,
          example: { data: { menuIds: [1, 2], homePageId: 2 } },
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

export const saveRoleMenus = createRoute({
  method: "put",
  path: "/roles/{id}/menus",
  tags: ["角色管理"],
  summary: "保存角色菜单授权与默认首页",
  description:
    "覆盖保存角色的页面/按钮权限与默认首页；回收权限时会自动吊销该角色名下全部用户的在线与休眠会话。",
  request: {
    params: RoleIdParamSchema,
    body: {
      required: true,
      description: "角色菜单与首页授权参数",
      content: {
        "application/json": {
          schema: SaveRoleMenusBodySchema,
          example: { menuIds: [1, 2, 100], homePageId: 2 },
        },
      },
    },
  },
  responses: {
    204: { description: "角色菜单授权已保存（无响应体）" },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const getRoleApiPermissions = createRoute({
  method: "get",
  path: "/roles/{id}/api-permissions",
  tags: ["角色管理"],
  summary: "获取角色已授权接口 ID 列表",
  description: "查询指定角色当前拥有的服务端接口权限 ID 集合。",
  request: {
    params: RoleIdParamSchema,
  },
  responses: {
    200: {
      description: "角色接口授权查询成功",
      content: {
        "application/json": {
          schema: RoleApiPermissionsResponseSchema,
          example: { data: { apiPermissionIds: [1, 2, 10] } },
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

export const saveRoleApiPermissions = createRoute({
  method: "put",
  path: "/roles/{id}/api-permissions",
  tags: ["角色管理"],
  summary: "保存角色接口权限授权",
  description:
    "覆盖保存指定角色的服务端接口权限集合；内置角色仅超级管理员可调整，回收接口权限时同步吊销关联用户会话。",
  request: {
    params: RoleIdParamSchema,
    body: {
      required: true,
      description: "角色接口授权参数",
      content: {
        "application/json": {
          schema: SaveRoleApiPermissionsBodySchema,
          example: { apiPermissionIds: [1, 2, 15] },
        },
      },
    },
  },
  responses: {
    204: { description: "角色接口权限已保存（无响应体）" },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const listApiPermissions = createRoute({
  method: "get",
  path: "/api-permissions",
  tags: ["接口权限管理"],
  summary: "查询接口权限目录",
  description:
    "返回系统全部接口权限定义并附带 assignable 标记（标明当前操作人是否有权向下级角色分配）。",
  responses: {
    200: {
      description: "接口权限目录查询成功",
      content: {
        "application/json": {
          schema: ApiPermissionsListResponseSchema,
          example: {
            data: [{ ...API_PERMISSION_EXAMPLE, assignable: true }],
          },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const listApiPermissionRoles = createRoute({
  method: "get",
  path: "/api-permissions/roles",
  tags: ["接口权限管理"],
  summary: "查询可配置接口权限的角色列表",
  description: "返回当前操作人有权在「接口权限管理」页面配置授权的角色清单。",
  responses: {
    200: {
      description: "可配置角色列表查询成功",
      content: {
        "application/json": {
          schema: ApiPermissionRolesResponseSchema,
          example: {
            data: [{ id: 2, name: "普通角色", code: "common", status: 1 }],
          },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const getApiPermission = createRoute({
  method: "get",
  path: "/api-permissions/{id}",
  tags: ["接口权限管理"],
  summary: "获取接口权限详情",
  description: "按 ID 查询单条服务端接口权限定义。",
  request: {
    params: ApiPermissionIdParamSchema,
  },
  responses: {
    200: {
      description: "接口权限详情查询成功",
      content: {
        "application/json": {
          schema: ApiPermissionDetailResponseSchema,
          example: { data: API_PERMISSION_EXAMPLE },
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

export const createApiPermission = createRoute({
  method: "post",
  path: "/api-permissions",
  tags: ["接口权限管理"],
  summary: "新增接口权限定义",
  description: "仅超级管理员可调用，在接口权限目录中注册新接口条目。",
  request: {
    body: {
      required: true,
      description: "新增接口权限参数",
      content: {
        "application/json": {
          schema: CreateApiPermissionBodySchema,
          example: {
            code: "api:report:list",
            name: "查询运营报表",
            module: "报表中心",
            method: "GET",
            path: "/reports/:id",
            description: "按报表 ID 查看汇总",
            sort: 10,
            status: 1,
          },
        },
      },
    },
  },
  responses: {
    201: {
      description: "接口权限创建成功",
      content: {
        "application/json": {
          schema: CreateApiPermissionResponseSchema,
          example: { data: { id: 45 } },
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

export const updateApiPermission = createRoute({
  method: "patch",
  path: "/api-permissions/{id}",
  tags: ["接口权限管理"],
  summary: "更新接口权限定义",
  description:
    "仅超级管理员可调用；若该接口权限已分配给任意角色，则禁止改动其 HTTP 方法与路径。",
  request: {
    params: ApiPermissionIdParamSchema,
    body: {
      required: true,
      description: "局部更新接口权限参数",
      content: {
        "application/json": {
          schema: UpdateApiPermissionBodySchema,
          example: {
            name: "查询报表详情",
            sort: 15,
            status: 1,
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: "接口权限更新成功",
      content: {
        "application/json": {
          schema: ApiPermissionDetailResponseSchema,
          example: { data: API_PERMISSION_EXAMPLE },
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
