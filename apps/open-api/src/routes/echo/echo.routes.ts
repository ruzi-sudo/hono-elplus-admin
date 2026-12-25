import { createRoute } from "@hono/zod-openapi";
import { createErrorResponse } from "../../common/schemas";
import { EchoRequestBodySchema, EchoResponseSchema } from "./echo.schema";

export const createEchoRoute = createRoute({
  method: "post",
  path: "/echo",
  tags: ["开放接入示例"],
  summary: "验证 HMAC 签名与防重放回执",
  description:
    "受 AppKey + HMAC-SHA256 签名、时间戳窗、Redis Nonce 防重放及 echo:write 权限保护的官方联调模板端点。",
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: EchoRequestBodySchema,
          example: {
            message: "Hello Open API",
            metadata: {
              env: "staging",
              retries: 0,
            },
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: "验签通过并返回请求回执与正文 SHA-256 摘要",
      content: {
        "application/json": {
          schema: EchoResponseSchema,
          example: {
            data: {
              requestId: "9f1c2e3a-4b5d-6e7f-8a9b-0c1d2e3f4a5b",
              appKey: "demo_partner_app",
              message: "Hello Open API",
              metadataKeys: ["env", "retries"],
              bodySha256:
                "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824",
              receivedAt: "2026-12-25T02:30:05.000Z",
            },
          },
        },
      },
    },
    401: createErrorResponse(
      "缺少签名头、时间戳超窗、Nonce 重放或签名无效",
      401,
      "Invalid request signature",
    ),
    403: createErrorResponse(
      "来源 IP 不在应用白名单或缺少 echo:write 权限",
      403,
      "Insufficient scope for this endpoint",
    ),
    413: createErrorResponse(
      "请求体大小超过 1 MiB 硬上限",
      413,
      "Payload too large",
    ),
    415: createErrorResponse(
      "请求体类型非 application/json",
      415,
      "Content-Type must be application/json",
    ),
    422: createErrorResponse(
      "请求参数或未知字段校验失败",
      422,
      "Invalid input: the field message (String must contain at least 1 character(s))",
    ),
    429: createErrorResponse(
      "触发限流或失败验签惩罚封禁",
      429,
      "Too many requests, please try again later",
    ),
    500: createErrorResponse("服务内部错误", 500, "Internal server error"),
  },
});
