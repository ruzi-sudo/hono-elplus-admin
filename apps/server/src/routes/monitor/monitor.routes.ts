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

export const listOnlineUsers = createRoute({
  method: "get",
  path: "/online-users",
  tags: ["monitor"],
  request: {
    query: ListOnlineUsersQuerySchema,
  },
  responses: {
    200: {
      description: "Paginated list of online user sessions",
      content: { "application/json": { schema: ListOnlineUsersResponseSchema } },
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
  tags: ["monitor"],
  request: {
    params: OnlineUserIdParamSchema,
  },
  responses: {
    204: { description: "Online session terminated" },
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
  tags: ["monitor"],
  request: {
    query: ListLoginLogsQuerySchema,
  },
  responses: {
    200: {
      description: "Paginated list of login logs",
      content: { "application/json": { schema: ListLoginLogsResponseSchema } },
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
  tags: ["monitor"],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: BatchDeleteLogsBodySchema } },
    },
  },
  responses: {
    204: { description: "Selected login logs deleted" },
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
  tags: ["monitor"],
  responses: {
    204: { description: "All login logs cleared" },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const listSystemLogs = createRoute({
  method: "get",
  path: "/system-logs",
  tags: ["monitor"],
  request: {
    query: ListSystemLogsQuerySchema,
  },
  responses: {
    200: {
      description: "Paginated list of system audit logs",
      content: { "application/json": { schema: ListSystemLogsResponseSchema } },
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
  tags: ["monitor"],
  request: {
    params: SystemLogIdParamSchema,
  },
  responses: {
    200: {
      description: "System audit log details",
      content: {
        "application/json": { schema: SystemLogDetailResponseSchema },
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
  tags: ["monitor"],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: BatchDeleteLogsBodySchema } },
    },
  },
  responses: {
    204: { description: "Selected system logs deleted" },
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
  tags: ["monitor"],
  responses: {
    204: { description: "All system logs cleared" },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});
