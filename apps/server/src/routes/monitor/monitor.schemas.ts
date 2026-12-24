import { z } from "@hono/zod-openapi";
import { MAX_BATCH_DELETE_IDS } from "../../common/constants";
import { toMarkdownEnumTable } from "../../common/openapi-helpers";
import {
  createDataResponseSchema,
  createPaginatedResponseSchema,
  optionalIntQuery,
  optionalIsoDateQuery,
  PaginationQueryFields,
  positiveIntParam,
} from "../../common/schemas";

const ONLINE_SESSION_STATE_DESC = toMarkdownEnumTable("在线会话活跃状态", [
  { value: "active", label: "活跃中（访问令牌有效）" },
  { value: "idle", label: "休眠可续期（访问令牌已过期，仍在刷新令牌窗口内）" },
]);

const LOGIN_STATUS_DESC = toMarkdownEnumTable("登录结果状态", [
  { value: 0, label: "登录失败" },
  { value: 1, label: "登录成功" },
]);

const SYSTEM_LOG_LEVEL_DESC = toMarkdownEnumTable("日志级别", [
  { value: 1, label: "正常（INFO）" },
  { value: 3, label: "异常（ERROR）" },
]);

export const OnlineUserIdParamSchema = positiveIntParam("在线会话记录 ID", 32);
export const SystemLogIdParamSchema = positiveIntParam("系统操作日志 ID", 108);

export const ListOnlineUsersQuerySchema = z
  .object({
    username: z
      .string()
      .trim()
      .max(64)
      .optional()
      .openapi({ description: "按用户名模糊筛选", example: "admin" }),
    sort: z
      .string()
      .trim()
      .max(32)
      .optional()
      .openapi({
        description: "排序字段与方向（格式：loginTime,desc）",
        example: "loginTime,desc",
      }),
    ...PaginationQueryFields,
  })
  .openapi({ description: "分页查询在线用户参数" });

export const ListLoginLogsQuerySchema = z
  .object({
    username: z
      .string()
      .trim()
      .max(64)
      .optional()
      .openapi({ description: "按用户名模糊筛选", example: "admin" }),
    status: optionalIntQuery(LOGIN_STATUS_DESC, {
      min: 0,
      max: 1,
      example: 1,
    }),
    startTime: optionalIsoDateQuery(
      "登录时间起始范围（ISO 8601 UTC）",
      "2026-12-24T00:00:00.000Z",
    ),
    endTime: optionalIsoDateQuery(
      "登录时间截止范围（ISO 8601 UTC）",
      "2026-12-24T23:59:59.999Z",
    ),
    sort: z
      .string()
      .trim()
      .max(32)
      .optional()
      .openapi({
        description: "排序字段与方向（格式：loginTime,desc）",
        example: "loginTime,desc",
      }),
    ...PaginationQueryFields,
  })
  .openapi({ description: "分页查询登录日志参数" });

export const ListSystemLogsQuerySchema = z
  .object({
    module: z
      .string()
      .trim()
      .max(64)
      .optional()
      .openapi({ description: "按操作模块名称筛选", example: "users" }),
    startTime: optionalIsoDateQuery(
      "请求时间起始范围（ISO 8601 UTC）",
      "2026-12-24T00:00:00.000Z",
    ),
    endTime: optionalIsoDateQuery(
      "请求时间截止范围（ISO 8601 UTC）",
      "2026-12-24T23:59:59.999Z",
    ),
    sort: z
      .string()
      .trim()
      .max(32)
      .optional()
      .openapi({
        description: "排序字段与方向（格式：requestTime,desc）",
        example: "requestTime,desc",
      }),
    ...PaginationQueryFields,
  })
  .openapi({ description: "分页查询系统操作日志参数" });

export const BatchDeleteLogsBodySchema = z
  .object({
    ids: z
      .array(z.number().int().positive())
      .max(MAX_BATCH_DELETE_IDS)
      .openapi({
        description: `待删除的日志记录 ID 列表（最多 ${MAX_BATCH_DELETE_IDS} 条）`,
        example: [101, 102],
      }),
  })
  .openapi({ description: "批量删除日志请求体" });

const SessionAuditBaseSchema = z.object({
  id: z
    .number()
    .int()
    .positive()
    .openapi({ description: "记录 ID", example: 32 }),
  userId: z
    .number()
    .int()
    .min(0)
    .openapi({ description: "关联用户 ID（未匹配用户时为 0）", example: 1 }),
  username: z
    .string()
    .openapi({ description: "账号用户名", example: "admin" }),
  ip: z
    .string()
    .openapi({ description: "客户端 IP 地址", example: "203.0.113.25" }),
  address: z
    .string()
    .openapi({ description: "公网 IP 归属地", example: "中国广东省深圳市" }),
  system: z
    .string()
    .openapi({ description: "客户端操作系统", example: "Windows" }),
  browser: z
    .string()
    .openapi({ description: "客户端浏览器与版本", example: "Chrome/132.0.0.0" }),
  loginTime: z.string().openapi({
    description: "登录时间（ISO 8601 UTC）",
    example: "2026-12-24T07:40:03.000Z",
  }),
});

export const OnlineUserItemSchema = SessionAuditBaseSchema.extend({
  sessionState: z
    .enum(["active", "idle"])
    .openapi({ description: ONLINE_SESSION_STATE_DESC, example: "active" }),
}).openapi({ description: "在线用户会话条目" });

export const LoginLogItemSchema = SessionAuditBaseSchema.extend({
  status: z
    .number()
    .int()
    .openapi({ description: LOGIN_STATUS_DESC, example: 1 }),
  behavior: z
    .string()
    .openapi({ description: "登录结果摘要", example: "Account login" }),
}).openapi({ description: "登录审计日志条目" });

export const SystemLogItemSchema = z
  .object({
    id: z
      .number()
      .int()
      .positive()
      .openapi({ description: "系统操作日志 ID", example: 108 }),
    userId: z
      .number()
      .int()
      .min(0)
      .openapi({ description: "操作人用户 ID", example: 1 }),
    username: z
      .string()
      .openapi({ description: "操作人用户名", example: "admin" }),
    level: z
      .number()
      .int()
      .openapi({ description: SYSTEM_LOG_LEVEL_DESC, example: 1 }),
    module: z
      .string()
      .openapi({ description: "目标业务模块", example: "menus" }),
    url: z
      .string()
      .openapi({ description: "归一化请求路径", example: "/menus/order" }),
    method: z
      .string()
      .openapi({ description: "HTTP 请求方法", example: "PUT" }),
    ip: z
      .string()
      .openapi({ description: "客户端 IP 地址", example: "203.0.113.25" }),
    address: z
      .string()
      .openapi({ description: "IP 归属地", example: "中国广东省深圳市" }),
    system: z
      .string()
      .openapi({ description: "操作系统", example: "Windows" }),
    browser: z
      .string()
      .openapi({ description: "浏览器类型", example: "Chrome/132.0.0.0" }),
    takesTime: z
      .number()
      .int()
      .openapi({ description: "接口耗时（毫秒）", example: 18 }),
    requestTime: z.string().openapi({
      description: "请求时间（ISO 8601 UTC）",
      example: "2026-12-24T07:45:12.000Z",
    }),
  })
  .openapi({ description: "系统操作审计日志条目" });

export const SystemLogDetailSchema = SystemLogItemSchema.extend({
  responseHeaders: z.record(z.string()).openapi({
    description: "已脱敏的 HTTP 响应头",
    example: { "content-type": "application/json; charset=UTF-8" },
  }),
  responseBody: z.unknown().openapi({
    description: "已脱敏的响应体（成功读请求默认省略）",
    example: null,
  }),
  requestHeaders: z.record(z.string()).openapi({
    description: "已脱敏的 HTTP 请求头",
    example: {
      authorization: "[REDACTED]",
      "content-type": "application/json",
    },
  }),
  requestBody: z.unknown().openapi({
    description: "已脱敏的请求体参数",
    example: { parentId: 5, orderedIds: [8, 6, 7, 14] },
  }),
  traceId: z.string().openapi({
    description: "请求链路追踪 ID",
    example: "trace-108-1798098312000",
  }),
}).openapi({ description: "系统操作审计日志详情" });

export const ListOnlineUsersResponseSchema =
  createPaginatedResponseSchema(OnlineUserItemSchema);
export const ListLoginLogsResponseSchema =
  createPaginatedResponseSchema(LoginLogItemSchema);
export const ListSystemLogsResponseSchema =
  createPaginatedResponseSchema(SystemLogItemSchema);
export const SystemLogDetailResponseSchema = createDataResponseSchema(
  SystemLogDetailSchema,
);
