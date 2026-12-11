import { createRoute, z } from "@hono/zod-openapi";
import { CreateRoleSchema, UpdateRoleSchema } from "@hono-elplus-admin/shared/validation";
import {
  CreateApiPermissionSchema,
  ListRolesQuerySchema,
  RoleMenuIdsSchema,
  SaveRoleMenuSchema,
  SaveRoleApiPermissionsSchema,
  UpdateApiPermissionSchema
} from "./role.schemas";
import {
  ErrorResponseSchema,
  ForbiddenResponse,
  successResponse,
  pageSchema
} from "../../common/schemas";
import { RoleListItemSchema, ApiPermissionSchema } from "./role.responses";
import { RoleMenuItemSchema } from "../menu/menu.responses";

export const listRoles = createRoute({
  method: "post",
  path: "/role",
  tags: ["role"],
  request: {
    body: { content: { "application/json": { schema: ListRolesQuerySchema } } }
  },
  responses: {
    200: successResponse("角色列表", pageSchema(RoleListItemSchema)),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const createRole = createRoute({
  method: "post",
  path: "/role/create",
  tags: ["role"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: CreateRoleSchema
        }
      }
    }
  },
  responses: {
    200: successResponse("创建成功", z.object({ id: z.number() })),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const updateRole = createRoute({
  method: "post",
  path: "/role/update",
  tags: ["role"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: UpdateRoleSchema
        }
      }
    }
  },
  responses: {
    200: successResponse("修改成功", z.object({})),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const deleteRole = createRoute({
  method: "post",
  path: "/role/delete",
  tags: ["role"],
  request: {
    body: {
      content: { "application/json": { schema: z.object({ id: z.number() }) } }
    }
  },
  responses: {
    200: successResponse("删除成功", z.object({})),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const saveRoleMenu = createRoute({
  method: "post",
  path: "/role/save-menu",
  tags: ["role"],
  request: {
    body: { content: { "application/json": { schema: SaveRoleMenuSchema } } }
  },
  responses: {
    200: successResponse("保存成功", z.object({})),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const roleMenu = createRoute({
  method: "post",
  path: "/role-menu",
  tags: ["role"],
  responses: {
    200: successResponse("菜单权限树", z.array(RoleMenuItemSchema)),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const roleMenuIds = createRoute({
  method: "post",
  path: "/role-menu-ids",
  tags: ["role"],
  request: {
    body: { content: { "application/json": { schema: RoleMenuIdsSchema } } }
  },
  responses: {
    200: successResponse(
      "角色已分配的菜单ID",
      z.object({ menuIds: z.array(z.number()), homePageId: z.number().nullable() })
    ),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const listApiPermissions = createRoute({
  method: "get",
  path: "/role-api-permissions",
  tags: ["role"],
  responses: {
    200: successResponse("接口权限列表", z.array(ApiPermissionSchema)),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const listApiPermissionRoles = createRoute({
  method: "get",
  path: "/role-api-permissions/roles",
  tags: ["role"],
  responses: {
    200: successResponse(
      "接口权限可配置角色列表",
      z.array(RoleListItemSchema.pick({ id: true, name: true, code: true, status: true }))
    ),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const getRoleApiPermissionIds = createRoute({
  method: "post",
  path: "/role-api-permission-ids",
  tags: ["role"],
  request: {
    body: { content: { "application/json": { schema: RoleMenuIdsSchema } } }
  },
  responses: {
    200: successResponse(
      "角色已分配的接口权限ID",
      z.object({ apiPermissionIds: z.array(z.number()) })
    ),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const saveRoleApiPermissions = createRoute({
  method: "post",
  path: "/role/save-api-permissions",
  tags: ["role"],
  request: {
    body: {
      content: {
        "application/json": { schema: SaveRoleApiPermissionsSchema }
      }
    }
  },
  responses: {
    200: successResponse("保存角色接口权限成功", z.object({})),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const createApiPermission = createRoute({
  method: "post",
  path: "/role-api-permissions/create",
  tags: ["role"],
  request: {
    body: {
      content: { "application/json": { schema: CreateApiPermissionSchema } }
    }
  },
  responses: {
    200: successResponse("创建接口权限成功", z.object({ id: z.number() })),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const updateApiPermission = createRoute({
  method: "post",
  path: "/role-api-permissions/update",
  tags: ["role"],
  request: {
    body: {
      content: { "application/json": { schema: UpdateApiPermissionSchema } }
    }
  },
  responses: {
    200: successResponse("更新接口权限成功", z.object({})),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});
