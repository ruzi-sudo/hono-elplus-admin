import { createRoute, z } from "@hono/zod-openapi";
import { CreateMenuSchema, UpdateMenuSchema } from "@hono-elplus-admin/shared/validation";
import { ErrorResponseSchema, ForbiddenResponse, successResponse } from "../../common/schemas";
import { MenuItemSchema } from "./menu.responses";

export const listMenus = createRoute({
  method: "post",
  path: "/menu",
  tags: ["menu"],
  responses: {
    200: successResponse("菜单列表", z.array(MenuItemSchema)),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const createMenu = createRoute({
  method: "post",
  path: "/menu/create",
  tags: ["menu"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: CreateMenuSchema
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

export const updateMenu = createRoute({
  method: "post",
  path: "/menu/update",
  tags: ["menu"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: UpdateMenuSchema
        }
      }
    }
  },
  responses: {
    200: successResponse("修改成功", z.object({})),
    "400": {
      description: "菜单被角色首页引用或参数错误",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const deleteMenu = createRoute({
  method: "post",
  path: "/menu/delete",
  tags: ["menu"],
  request: {
    body: {
      content: {
        "application/json": { schema: z.object({ id: z.coerce.number() }) }
      }
    }
  },
  responses: {
    200: successResponse("删除成功", z.object({})),
    "400": {
      description: "菜单被角色首页引用或参数错误",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const getAsyncRoutes = createRoute({
  method: "get",
  path: "/get-async-routes",
  tags: ["menu"],
  responses: {
    "200": { description: "动态路由" },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    }
  }
});
