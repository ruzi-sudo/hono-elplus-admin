import { z } from "@hono/zod-openapi";
import { toMarkdownEnumTable } from "../../common/openapi-helpers";

const SERVICE_STATUS_DESC = toMarkdownEnumTable("服务健康状态", [
  { value: "ok", label: "所有依赖正常" },
  { value: "degraded", label: "辅助缓存降级运行" },
]);

const CHECK_STATUS_DESC = toMarkdownEnumTable("单项依赖健康状态", [
  { value: "ok", label: "连通正常" },
  { value: "degraded", label: "连接异常并启用本地降级" },
]);

export const HealthDataSchema = z
  .object({
    status: z.enum(["ok", "degraded"]).openapi({
      description: SERVICE_STATUS_DESC,
      example: "ok",
    }),
    service: z.literal("open-api").openapi({
      description: "服务标识",
      example: "open-api",
    }),
    timestamp: z.string().openapi({
      description: "当前 UTC ISO 8601 时间",
      example: "2026-12-25T02:30:00.000Z",
    }),
    checks: z
      .object({
        redis: z.enum(["ok", "degraded"]).openapi({
          description: CHECK_STATUS_DESC,
          example: "ok",
        }),
      })
      .openapi({ description: "依赖探活状态摘要" }),
  })
  .openapi("OpenApiHealthData");

export const HealthResponseSchema = z
  .object({
    data: HealthDataSchema,
  })
  .openapi("OpenApiHealthResponse");

export const MetaDataSchema = z
  .object({
    service: z.literal("open-api").openapi({
      description: "开放服务标识",
      example: "open-api",
    }),
    apiVersion: z.literal("v1").openapi({
      description: "当前开放接口主版本",
      example: "v1",
    }),
    serverTime: z.string().openapi({
      description: "服务端当前 UTC 时间（ISO 8601）",
      example: "2026-12-25T02:30:00.000Z",
    }),
    unixTimestamp: z.number().int().openapi({
      description: "服务端 Unix 秒级时间戳，用于客户端时钟校准",
      example: 1798165800,
    }),
    signatureWindowSeconds: z.number().int().openapi({
      description: "签名允许的最大时间偏移窗口（秒）",
      example: 300,
    }),
  })
  .openapi("OpenApiMetaData");

export const MetaResponseSchema = z
  .object({
    data: MetaDataSchema,
  })
  .openapi("OpenApiMetaResponse");
