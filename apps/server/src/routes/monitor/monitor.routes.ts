import { z } from "@hono/zod-openapi";
import { createRoute } from "@hono/zod-openapi";
import {
  OnlineListQuerySchema,
  LoginListQuerySchema,
  SystemListQuerySchema,
  DetailQuerySchema
} from "./monitor.schemas";
import {
  ErrorResponseSchema,
  ForbiddenResponse,
  successResponse,
  pageSchema
} from "../../common/schemas";
import {
  OnlineUserSchema,
  LoginLogSchema,
  SystemLogSchema,
  SystemLogDetailSchema
} from "./monitor.responses";

const sessionFailureResponses = {
  "503": {
    description: "会话依赖暂时不可用，操作未完成",
    content: { "application/json": { schema: ErrorResponseSchema } }
  },
  "500": {
    description: "服务器内部错误",
    content: { "application/json": { schema: ErrorResponseSchema } }
  }
} as const;

export const onlineLogs = createRoute({
  method: "post",
  path: "/online-logs",
  tags: ["monitor"],
  request: {
    body: { content: { "application/json": { schema: OnlineListQuerySchema } } }
  },
  responses: {
    200: successResponse("在线用户列表", pageSchema(OnlineUserSchema)),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const loginLogs = createRoute({
  method: "post",
  path: "/login-logs",
  tags: ["monitor"],
  request: {
    body: { content: { "application/json": { schema: LoginListQuerySchema } } }
  },
  responses: {
    200: successResponse("登录日志列表", pageSchema(LoginLogSchema)),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const systemLogs = createRoute({
  method: "post",
  path: "/system-logs",
  tags: ["monitor"],
  request: {
    body: { content: { "application/json": { schema: SystemListQuerySchema } } }
  },
  responses: {
    200: successResponse("系统日志列表", pageSchema(SystemLogSchema)),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const systemLogsDetail = createRoute({
  method: "post",
  path: "/system-logs-detail",
  tags: ["monitor"],
  request: {
    body: { content: { "application/json": { schema: DetailQuerySchema } } }
  },
  responses: {
    200: successResponse("系统日志详情", SystemLogDetailSchema),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const forceOffline = createRoute({
  method: "post",
  path: "/online-logs/force-offline",
  tags: ["monitor"],
  request: {
    body: {
      content: { "application/json": { schema: z.object({ id: z.number() }) } }
    }
  },
  responses: {
    ...sessionFailureResponses,
    200: successResponse("强退成功", z.object({})),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const userLogout = createRoute({
  method: "post",
  path: "/logout",
  tags: ["monitor"],
  responses: {
    ...sessionFailureResponses,
    "401": {
      description: "登录状态已失效",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    200: successResponse("退出成功", z.object({}))
  }
});

export const deleteSystemLogs = createRoute({
  method: "post",
  path: "/system-logs/delete",
  tags: ["monitor"],
  request: {
    body: {
      content: {
        "application/json": { schema: z.object({ ids: z.array(z.number()) }) }
      }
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

export const clearSystemLogs = createRoute({
  method: "post",
  path: "/system-logs/clear",
  tags: ["monitor"],
  responses: {
    200: successResponse("清空成功", z.object({})),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const deleteLoginLogs = createRoute({
  method: "post",
  path: "/login-logs/delete",
  tags: ["monitor"],
  request: {
    body: {
      content: {
        "application/json": { schema: z.object({ ids: z.array(z.number()) }) }
      }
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

export const clearLoginLogs = createRoute({
  method: "post",
  path: "/login-logs/clear",
  tags: ["monitor"],
  responses: {
    200: successResponse("清空成功", z.object({})),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});
