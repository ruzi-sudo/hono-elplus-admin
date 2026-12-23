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

export const listRoles = createRoute({
  method: "get",
  path: "/roles",
  tags: ["roles"],
  request: {
    query: ListRolesQuerySchema,
  },
  responses: {
    200: {
      description: "Paginated list of roles",
      content: { "application/json": { schema: ListRolesResponseSchema } },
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
  tags: ["roles"],
  responses: {
    200: {
      description: "Selectable role options",
      content: { "application/json": { schema: RoleOptionsResponseSchema } },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const getRole = createRoute({
  method: "get",
  path: "/roles/{id}",
  tags: ["roles"],
  request: {
    params: RoleIdParamSchema,
  },
  responses: {
    200: {
      description: "Role details",
      content: { "application/json": { schema: RoleDetailResponseSchema } },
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
  tags: ["roles"],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: CreateRoleBodySchema } },
    },
  },
  responses: {
    201: {
      description: "Role created",
      content: { "application/json": { schema: CreateRoleResponseSchema } },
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
  tags: ["roles"],
  request: {
    params: RoleIdParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: UpdateRoleBodySchema } },
    },
  },
  responses: {
    200: {
      description: "Role updated",
      content: { "application/json": { schema: RoleDetailResponseSchema } },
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
  tags: ["roles"],
  request: {
    params: RoleIdParamSchema,
  },
  responses: {
    204: { description: "Role deleted" },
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
  tags: ["roles"],
  request: {
    params: RoleIdParamSchema,
  },
  responses: {
    200: {
      description: "Menu grants and home page for role",
      content: { "application/json": { schema: RoleMenusResponseSchema } },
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
  tags: ["roles"],
  request: {
    params: RoleIdParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: SaveRoleMenusBodySchema } },
    },
  },
  responses: {
    204: { description: "Role menu grants updated" },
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
  tags: ["roles"],
  request: {
    params: RoleIdParamSchema,
  },
  responses: {
    200: {
      description: "API permission IDs granted to role",
      content: {
        "application/json": { schema: RoleApiPermissionsResponseSchema },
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
  tags: ["roles"],
  request: {
    params: RoleIdParamSchema,
    body: {
      required: true,
      content: {
        "application/json": { schema: SaveRoleApiPermissionsBodySchema },
      },
    },
  },
  responses: {
    204: { description: "Role API permissions updated" },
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
  tags: ["api-permissions"],
  responses: {
    200: {
      description: "API permission definitions catalog",
      content: {
        "application/json": { schema: ApiPermissionsListResponseSchema },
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
  tags: ["api-permissions"],
  responses: {
    200: {
      description: "Roles configurable for API permissions",
      content: {
        "application/json": { schema: ApiPermissionRolesResponseSchema },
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
  tags: ["api-permissions"],
  request: {
    params: ApiPermissionIdParamSchema,
  },
  responses: {
    200: {
      description: "API permission details",
      content: {
        "application/json": { schema: ApiPermissionDetailResponseSchema },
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
  tags: ["api-permissions"],
  request: {
    body: {
      required: true,
      content: {
        "application/json": { schema: CreateApiPermissionBodySchema },
      },
    },
  },
  responses: {
    201: {
      description: "API permission created",
      content: {
        "application/json": { schema: CreateApiPermissionResponseSchema },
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
  tags: ["api-permissions"],
  request: {
    params: ApiPermissionIdParamSchema,
    body: {
      required: true,
      content: {
        "application/json": { schema: UpdateApiPermissionBodySchema },
      },
    },
  },
  responses: {
    200: {
      description: "API permission updated",
      content: {
        "application/json": { schema: ApiPermissionDetailResponseSchema },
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
