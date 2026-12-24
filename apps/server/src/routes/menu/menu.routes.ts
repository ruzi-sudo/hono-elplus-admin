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
  AsyncRoutesResponseSchema,
  CreateMenuBodySchema,
  CreateMenuResponseSchema,
  ListMenuOptionsResponseSchema,
  ListMenusResponseSchema,
  MenuDetailResponseSchema,
  MenuIdParamSchema,
  ReorderMenusBodySchema,
  UpdateMenuBodySchema,
} from "./menu.schemas";

export const listMenus = createRoute({
  method: "get",
  path: "/menus",
  tags: ["menus"],
  responses: {
    200: {
      description: "List of all menu and button definitions",
      content: { "application/json": { schema: ListMenusResponseSchema } },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const listMenuOptions = createRoute({
  method: "get",
  path: "/menus/options",
  tags: ["menus"],
  responses: {
    200: {
      description: "Menu tree options for role permission setup",
      content: {
        "application/json": { schema: ListMenuOptionsResponseSchema },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const reorderMenus = createRoute({
  method: "put",
  path: "/menus/order",
  tags: ["menus"],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: ReorderMenusBodySchema } },
    },
  },
  responses: {
    204: { description: "Menu order updated" },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const getMenu = createRoute({
  method: "get",
  path: "/menus/{id}",
  tags: ["menus"],
  request: {
    params: MenuIdParamSchema,
  },
  responses: {
    200: {
      description: "Menu details",
      content: { "application/json": { schema: MenuDetailResponseSchema } },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const createMenu = createRoute({
  method: "post",
  path: "/menus",
  tags: ["menus"],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: CreateMenuBodySchema } },
    },
  },
  responses: {
    201: {
      description: "Menu created",
      content: { "application/json": { schema: CreateMenuResponseSchema } },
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

export const updateMenu = createRoute({
  method: "patch",
  path: "/menus/{id}",
  tags: ["menus"],
  request: {
    params: MenuIdParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: UpdateMenuBodySchema } },
    },
  },
  responses: {
    200: {
      description: "Menu updated",
      content: { "application/json": { schema: MenuDetailResponseSchema } },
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

export const deleteMenu = createRoute({
  method: "delete",
  path: "/menus/{id}",
  tags: ["menus"],
  request: {
    params: MenuIdParamSchema,
  },
  responses: {
    204: { description: "Menu deleted" },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const listAsyncRoutes = createRoute({
  method: "get",
  path: "/routes",
  tags: ["menus"],
  responses: {
    200: {
      description: "Accessible routes and denied paths for current user",
      content: { "application/json": { schema: AsyncRoutesResponseSchema } },
    },
    401: UnauthorizedResponse,
    500: InternalErrorResponse,
  },
});
