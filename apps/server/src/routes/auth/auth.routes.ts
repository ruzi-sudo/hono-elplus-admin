import { createRoute, z } from "@hono/zod-openapi";
import {
  LoginBodySchema,
  RefreshBodySchema,
  RegisterBodySchema,
  LoginResponseSchema,
  RefreshResponseSchema
} from "./auth.schemas";
import { ErrorResponseSchema, successResponse } from "../../common/schemas";

const authFailureResponses = {
  401: {
    description: "登录状态已失效",
    content: { "application/json": { schema: ErrorResponseSchema } }
  },
  429: {
    description: "请求过于频繁",
    content: { "application/json": { schema: ErrorResponseSchema } }
  },
  503: {
    description: "依赖暂时不可用，保留客户端身份后重试",
    content: { "application/json": { schema: ErrorResponseSchema } }
  },
  500: {
    description: "服务器内部错误",
    content: { "application/json": { schema: ErrorResponseSchema } }
  }
} as const;

export const login = createRoute({
  method: "post",
  path: "/login",
  tags: ["auth"],
  request: { body: { content: { "application/json": { schema: LoginBodySchema } } } },
  responses: {
    ...authFailureResponses,
    200: {
      description: "登录成功",
      content: { "application/json": { schema: LoginResponseSchema } }
    },
    400: {
      description: "参数错误",
      content: { "application/json": { schema: ErrorResponseSchema } }
    }
  }
});

export const register = createRoute({
  method: "post",
  path: "/register",
  tags: ["auth"],
  request: { body: { content: { "application/json": { schema: RegisterBodySchema } } } },
  responses: {
    ...authFailureResponses,
    200: successResponse("注册成功", z.object({ id: z.number() })),
    403: {
      description: "公开注册未启用",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    400: {
      description: "参数错误",
      content: { "application/json": { schema: ErrorResponseSchema } }
    }
  }
});

export const refreshToken = createRoute({
  method: "post",
  path: "/refresh-token",
  tags: ["auth"],
  request: { body: { content: { "application/json": { schema: RefreshBodySchema } } } },
  responses: {
    ...authFailureResponses,
    200: {
      description: "刷新成功",
      content: { "application/json": { schema: RefreshResponseSchema } }
    },
    400: {
      description: "参数错误",
      content: { "application/json": { schema: ErrorResponseSchema } }
    }
  }
});

export const logout = createRoute({
  method: "post",
  path: "/logout",
  tags: ["auth"],
  responses: {
    ...authFailureResponses,
    200: successResponse("退出成功", z.object({}))
  }
});
