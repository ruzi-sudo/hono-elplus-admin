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
  UserRoleIdsResponseSchema,
} from "./user.schemas";

export const listUsers = createRoute({
  method: "get",
  path: "/users",
  tags: ["users"],
  request: {
    query: ListUsersQuerySchema,
  },
  responses: {
    200: {
      description: "Paginated list of users",
      content: { "application/json": { schema: ListUsersResponseSchema } },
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
  tags: ["users"],
  request: {
    params: UserIdParamSchema,
  },
  responses: {
    200: {
      description: "User details",
      content: { "application/json": { schema: UserDetailResponseSchema } },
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
  tags: ["users"],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: CreateUserBodySchema } },
    },
  },
  responses: {
    201: {
      description: "User created",
      content: { "application/json": { schema: CreateUserResponseSchema } },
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
  tags: ["users"],
  request: {
    params: UserIdParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: UpdateUserBodySchema } },
    },
  },
  responses: {
    200: {
      description: "User updated",
      content: { "application/json": { schema: UserDetailResponseSchema } },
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
  tags: ["users"],
  request: {
    params: UserIdParamSchema,
  },
  responses: {
    204: { description: "User deleted" },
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
  tags: ["users"],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: BatchDeleteUsersBodySchema } },
    },
  },
  responses: {
    204: { description: "Users deleted" },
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
  tags: ["users"],
  request: {
    params: UserIdParamSchema,
    body: {
      required: true,
      content: {
        "application/json": { schema: ResetUserPasswordBodySchema },
      },
    },
  },
  responses: {
    204: { description: "User password reset" },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const listUserRoleIds = createRoute({
  method: "get",
  path: "/users/{id}/roles",
  tags: ["users"],
  request: {
    params: UserIdParamSchema,
  },
  responses: {
    200: {
      description: "Assigned role IDs for user",
      content: { "application/json": { schema: UserRoleIdsResponseSchema } },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});
