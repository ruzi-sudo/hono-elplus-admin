import * as z from "zod";
import { MAX_BATCH_DELETE_IDS } from "../../common/constants";
import {
  createDataResponseSchema,
  createPaginatedResponseSchema,
  optionalIntQuery,
  optionalIsoDateQuery,
  PaginationQueryFields,
  positiveIntParam,
} from "../../common/schemas";

export const OnlineUserIdParamSchema = positiveIntParam(
  "Online user session ID",
);
export const SystemLogIdParamSchema = positiveIntParam("System log ID");

export const ListOnlineUsersQuerySchema = z.object({
  username: z.string().trim().max(64).optional().describe("Filter by username"),
  sort: z
    .string()
    .trim()
    .max(32)
    .optional()
    .describe("Sort field and order (e.g. loginTime,desc)"),
  ...PaginationQueryFields,
});

export const ListLoginLogsQuerySchema = z.object({
  username: z.string().trim().max(64).optional().describe("Filter by username"),
  status: optionalIntQuery("Login status (0 failed, 1 succeeded)", {
    min: 0,
    max: 1,
  }),
  startTime: optionalIsoDateQuery("Filter login time start (ISO 8601)"),
  endTime: optionalIsoDateQuery("Filter login time end (ISO 8601)"),
  sort: z
    .string()
    .trim()
    .max(32)
    .optional()
    .describe("Sort field and order (e.g. loginTime,desc)"),
  ...PaginationQueryFields,
});

export const ListSystemLogsQuerySchema = z.object({
  module: z.string().trim().max(64).optional().describe("Filter by module name"),
  startTime: optionalIsoDateQuery("Filter request time start (ISO 8601)"),
  endTime: optionalIsoDateQuery("Filter request time end (ISO 8601)"),
  sort: z
    .string()
    .trim()
    .max(32)
    .optional()
    .describe("Sort field and order (e.g. requestTime,desc)"),
  ...PaginationQueryFields,
});

export const BatchDeleteLogsBodySchema = z.object({
  ids: z
    .array(z.number().int().positive())
    .max(MAX_BATCH_DELETE_IDS)
    .describe("Log record IDs to delete"),
});

const SessionAuditBaseSchema = z.object({
  id: z.number().int().positive().describe("Online session record ID"),
  userId: z.number().int().min(0).describe("User ID"),
  username: z.string().describe("Account username"),
  ip: z.string().describe("Client IP address"),
  address: z.string().describe("Resolved client location"),
  system: z.string().describe("Client operating system"),
  browser: z.string().describe("Client browser name"),
  loginTime: z.string().describe("Sign-in ISO 8601 UTC timestamp"),
});

export const OnlineUserItemSchema = SessionAuditBaseSchema.extend({
  sessionState: z
    .enum(["active", "idle"])
    .describe("Session state (active or idle)"),
});

export const LoginLogItemSchema = SessionAuditBaseSchema.extend({
  status: z.number().int().describe("Login status (0 failed, 1 succeeded)"),
  behavior: z.string().describe("Login outcome summary"),
});

export const SystemLogItemSchema = z.object({
  id: z.number().int().positive().describe("System log ID"),
  userId: z.number().int().min(0).describe("Actor user ID"),
  username: z.string().describe("Actor username"),
  level: z.number().int().describe("Log severity level"),
  module: z.string().describe("Target resource module"),
  url: z.string().describe("Request endpoint path"),
  method: z.string().describe("HTTP request method"),
  ip: z.string().describe("Client IP address"),
  address: z.string().describe("Resolved client location"),
  system: z.string().describe("Client operating system"),
  browser: z.string().describe("Client browser name"),
  takesTime: z.number().int().describe("Request duration in milliseconds"),
  requestTime: z.string().describe("Request ISO 8601 UTC timestamp"),
});

export const SystemLogDetailSchema = SystemLogItemSchema.extend({
  responseHeaders: z
    .record(z.string())
    .describe("Redacted HTTP response headers"),
  responseBody: z.unknown().describe("Redacted response body"),
  requestHeaders: z
    .record(z.string())
    .describe("Redacted HTTP request headers"),
  requestBody: z.unknown().describe("Redacted request body"),
  traceId: z.string().describe("Request trace identifier"),
});

export const ListOnlineUsersResponseSchema =
  createPaginatedResponseSchema(OnlineUserItemSchema);
export const ListLoginLogsResponseSchema =
  createPaginatedResponseSchema(LoginLogItemSchema);
export const ListSystemLogsResponseSchema =
  createPaginatedResponseSchema(SystemLogItemSchema);
export const SystemLogDetailResponseSchema = createDataResponseSchema(
  SystemLogDetailSchema,
);
