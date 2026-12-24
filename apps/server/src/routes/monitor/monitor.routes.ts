import { createRoute } from "@hono/zod-openapi";
import {
  BadRequestResponse,
  ForbiddenResponse,
  InternalErrorResponse,
  NotFoundResponse,
  UnauthorizedResponse,
  ValidationErrorResponse,
} from "../../common/schemas";
import {
  BatchDeleteLogsBodySchema,
  ListLoginLogsQuerySchema,
  ListLoginLogsResponseSchema,
  ListOnlineUsersQuerySchema,
  ListOnlineUsersResponseSchema,
  ListSystemLogsQuerySchema,
  ListSystemLogsResponseSchema,
  OnlineUserIdParamSchema,
  SystemLogDetailResponseSchema,
  SystemLogIdParamSchema,
} from "./monitor.schemas";

const ONLINE_USER_EXAMPLE = {
  id: 32,
  userId: 1,
  username: "admin",
  ip: "203.0.113.25",
  address: "中国广东省深圳市",
  system: "Windows",
  browser: "Chrome/132.0.0.0",
  loginTime: "2026-12-24T07:40:03.000Z",
  sessionState: "active" as const,
};

const LOGIN_LOG_EXAMPLE = {
  id: 12,
  userId: 1,
  username: "admin",
  ip: "203.0.113.25",
  address: "中国广东省深圳市",
  system: "Windows",
  browser: "Chrome/132.0.0.0",
  status: 1,
  behavior: "Account login",
  loginTime: "2026-12-24T07:40:03.000Z",
};

const SYSTEM_LOG_EXAMPLE = {
  id: 108,
  userId: 1,
  username: "admin",
  level: 1,
  module: "menus",
  url: "/menus/order",
  method: "PUT",
  ip: "203.0.113.25",
  address: "中国广东省深圳市",
  system: "Windows",
  browser: "Chrome/132.0.0.0",
  takesTime: 18,
  requestTime: "2026-12-24T07:45:12.000Z",
};

export const listOnlineUsers = createRoute({
  method: "get",
  path: "/online-users",
  tags: ["系统监控与日志"],
  summary: "分页查询在线用户会话",
  description:
    "查询前先自动清理已完全过期的在线会话，并从 Redis 实时解析每条会话的活跃状态（active 活跃中 / idle 休眠可续期）；非超级管理员仅可见自己及下级角色用户的会话。",
  request: {
    query: ListOnlineUsersQuerySchema,
  },
  responses: {
    200: {
      description: "在线用户列表查询成功",
      content: {
        "application/json": {
          schema: ListOnlineUsersResponseSchema,
          example: {
            data: [ONLINE_USER_EXAMPLE],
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

export const forceOffline = createRoute({
  method: "delete",
  path: "/online-users/{id}",
  tags: ["系统监控与日志"],
  summary: "强制指定会话下线",
  description:
    "立即销毁目标在线会话对应的 Better Auth 会话、在线记录与 Redis 活跃/刷新凭据，并标记强退原因（forced_offline）。",
  request: {
    params: OnlineUserIdParamSchema,
  },
  responses: {
    204: { description: "目标会话已被强制下线（无响应体）" },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const listLoginLogs = createRoute({
  method: "get",
  path: "/login-logs",
  tags: ["系统监控与日志"],
  summary: "分页查询登录日志",
  description: "按用户名、登录状态及时间区间分页查询登录成功与失败审计记录。",
  request: {
    query: ListLoginLogsQuerySchema,
  },
  responses: {
    200: {
      description: "登录日志查询成功",
      content: {
        "application/json": {
          schema: ListLoginLogsResponseSchema,
          example: {
            data: [LOGIN_LOG_EXAMPLE],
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

export const batchDeleteLoginLogs = createRoute({
  method: "delete",
  path: "/login-logs/batch",
  tags: ["系统监控与日志"],
  summary: "批量删除登录日志",
  description:
    "仅超级管理员可调用，按 ID 列表批量删除登录审计日志（单次最多 100 条）。",
  request: {
    body: {
      required: true,
      description: "待删除登录日志 ID 集合",
      content: {
        "application/json": {
          schema: BatchDeleteLogsBodySchema,
          example: { ids: [101, 102] },
        },
      },
    },
  },
  responses: {
    204: { description: "选中登录日志已删除（无响应体）" },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const clearLoginLogs = createRoute({
  method: "delete",
  path: "/login-logs",
  tags: ["系统监控与日志"],
  summary: "清空全部登录日志",
  description: "仅超级管理员可调用，清空全部登录审计日志记录。",
  responses: {
    204: { description: "全部登录日志已清空（无响应体）" },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const listSystemLogs = createRoute({
  method: "get",
  path: "/system-logs",
  tags: ["系统监控与日志"],
  summary: "分页查询系统操作日志",
  description: "按模块名与时间范围分页查询后台写操作及受审计接口的系统日志列表。",
  request: {
    query: ListSystemLogsQuerySchema,
  },
  responses: {
    200: {
      description: "系统操作日志查询成功",
      content: {
        "application/json": {
          schema: ListSystemLogsResponseSchema,
          example: {
            data: [SYSTEM_LOG_EXAMPLE],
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

export const getSystemLogDetail = createRoute({
  method: "get",
  path: "/system-logs/{id}",
  tags: ["系统监控与日志"],
  summary: "获取系统操作日志详情",
  description:
    "查询指定操作日志的脱敏请求头、脱敏请求体、响应头与链路追踪 ID；非超级管理员仅可查看本人产生的日志详情。",
  request: {
    params: SystemLogIdParamSchema,
  },
  responses: {
    200: {
      description: "系统操作日志详情查询成功",
      content: {
        "application/json": {
          schema: SystemLogDetailResponseSchema,
          example: {
            data: {
              ...SYSTEM_LOG_EXAMPLE,
              requestHeaders: {
                authorization: "[REDACTED]",
                "content-type": "application/json",
              },
              requestBody: { parentId: 5, orderedIds: [8, 6, 7, 14] },
              responseHeaders: {
                "content-type": "application/json; charset=UTF-8",
              },
              responseBody: null,
              traceId: "trace-108-1798098312000",
            },
          },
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

export const batchDeleteSystemLogs = createRoute({
  method: "delete",
  path: "/system-logs/batch",
  tags: ["系统监控与日志"],
  summary: "批量删除系统操作日志",
  description:
    "仅超级管理员可调用，按 ID 列表批量删除系统操作日志及其关联详情（单次最多 100 条）。",
  request: {
    body: {
      required: true,
      description: "待删除系统日志 ID 集合",
      content: {
        "application/json": {
          schema: BatchDeleteLogsBodySchema,
          example: { ids: [108, 109] },
        },
      },
    },
  },
  responses: {
    204: { description: "选中系统操作日志已删除（无响应体）" },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const clearSystemLogs = createRoute({
  method: "delete",
  path: "/system-logs",
  tags: ["系统监控与日志"],
  summary: "清空全部系统操作日志",
  description: "仅超级管理员可调用，清空全部系统操作日志与明细表记录。",
  responses: {
    204: { description: "全部系统操作日志已清空（无响应体）" },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});
