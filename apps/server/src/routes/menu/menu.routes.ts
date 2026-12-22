import { createRoute, z } from "@hono/zod-openapi";
import { ErrorResponseSchema, ForbiddenResponse } from "../../common/schemas";

export const listMenus = createRoute({
  method: "post",
  path: "/menu",
  tags: ["menu"],
  responses: {
    "200": { description: "菜单列表" },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
  },
});

export const createMenu = createRoute({
  method: "post",
  path: "/menu/create",
  tags: ["menu"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            parentId: z.coerce.number().optional(),
            menuType: z.coerce.number().default(0),
            title: z.string().min(1),
            name: z.string().optional(),
            path: z.string().optional(),
            component: z.string().optional(),
            rank: z.coerce.number().optional(),
            redirect: z.string().optional(),
            icon: z.string().optional(),
            extraIcon: z.string().optional(),
            enterTransition: z.string().optional(),
            leaveTransition: z.string().optional(),
            activePath: z.string().optional(),
            auths: z.string().optional(),
            keepAlive: z.coerce.number().optional(),
            hiddenTag: z.coerce.number().optional(),
            fixedTag: z.coerce.number().optional(),
            showLink: z.coerce.number().optional(),
            showParent: z.coerce.number().optional(),
            status: z.coerce.number().optional(),
          }),
        },
      },
    },
  },
  responses: {
    "200": { description: "创建成功" },
    "400": {
      description: "参数错误或路由名称/路径已存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "上级菜单不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const updateMenu = createRoute({
  method: "post",
  path: "/menu/update",
  tags: ["menu"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            id: z.coerce.number(),
            parentId: z.coerce.number().optional(),
            menuType: z.coerce.number().optional(),
            title: z.string().min(1).optional(),
            name: z.string().optional(),
            path: z.string().optional(),
            component: z.string().optional(),
            rank: z.coerce.number().optional(),
            redirect: z.string().optional(),
            icon: z.string().optional(),
            extraIcon: z.string().optional(),
            enterTransition: z.string().optional(),
            leaveTransition: z.string().optional(),
            activePath: z.string().optional(),
            auths: z.string().optional(),
            keepAlive: z.coerce.number().optional(),
            hiddenTag: z.coerce.number().optional(),
            fixedTag: z.coerce.number().optional(),
            showLink: z.coerce.number().optional(),
            showParent: z.coerce.number().optional(),
            status: z.coerce.number().optional(),
          }),
        },
      },
    },
  },
  responses: {
    "200": { description: "修改成功" },
    "400": {
      description: "菜单被角色首页引用或参数错误",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "菜单或上级菜单不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const deleteMenu = createRoute({
  method: "post",
  path: "/menu/delete",
  tags: ["menu"],
  request: {
    body: {
      content: {
        "application/json": { schema: z.object({ id: z.coerce.number() }) },
      },
    },
  },
  responses: {
    "200": { description: "删除成功" },
    "400": {
      description: "菜单被角色首页引用或参数错误",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
    "403": ForbiddenResponse,
    "404": {
      description: "菜单不存在",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});

export const getAsyncRoutes = createRoute({
  method: "get",
  path: "/get-async-routes",
  tags: ["menu"],
  responses: {
    "200": {
      description:
        "当前用户的动态路由（data: AsyncRoute[]）与无权访问的系统页面路径列表（forbiddenPaths: string[]）",
    },
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } },
    },
  },
});
