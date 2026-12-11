import { z } from "@hono/zod-openapi";

/** Public online-session projection; credentials never appear here. */
export const OnlineUserSchema = z.object({
  id: z.number(),
  userId: z.number(),
  username: z.string(),
  ip: z.string(),
  address: z.string(),
  system: z.string(),
  browser: z.string(),
  loginTime: z.string().nullable()
});

/** Login audit projection. */
export const LoginLogSchema = OnlineUserSchema.extend({ status: z.number(), behavior: z.string() });

/** Operation audit projection. */
export const SystemLogSchema = z.object({
  id: z.number(),
  userId: z.number(),
  username: z.string(),
  level: z.number(),
  module: z.string(),
  url: z.string(),
  method: z.string(),
  ip: z.string(),
  address: z.string(),
  system: z.string(),
  browser: z.string(),
  takesTime: z.number(),
  requestTime: z.string().nullable()
});

/** Stored, redacted detail; traceId is empty for historical records without a request ID. */
export const SystemLogDetailSchema = SystemLogSchema.extend({
  responseHeaders: z.record(z.string(), z.string()),
  responseBody: z.unknown(),
  requestHeaders: z.record(z.string(), z.string()),
  requestBody: z.unknown(),
  traceId: z.string()
});
