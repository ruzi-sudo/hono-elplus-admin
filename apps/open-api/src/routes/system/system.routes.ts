import { createRoute } from "@hono/zod-openapi";
import { createErrorResponse } from "../../common/schemas";
import { HealthResponseSchema, MetaResponseSchema } from "./system.schema";

export const getHealthRoute = createRoute({
  method: "get",
  path: "/health",
  tags: ["公共基础服务"],
  summary: "查询开放服务健康状态",
  description:
    "对外公开探活端点，返回服务运行状态与 Redis 连通摘要，不暴露任何内部主机地址或拓扑信息。",
  security: [],
  responses: {
    200: {
      description: "健康检查结果",
      content: {
        "application/json": {
          schema: HealthResponseSchema,
          example: {
            data: {
              status: "ok",
              service: "open-api",
              timestamp: "2026-12-25T02:30:00.000Z",
              checks: {
                redis: "ok",
              },
            },
          },
        },
      },
    },
    429: createErrorResponse(
      "触发限流",
      429,
      "Too many requests, please try again later",
    ),
    500: createErrorResponse("服务内部错误", 500, "Internal server error"),
  },
});

export const getMetaRoute = createRoute({
  method: "get",
  path: "/meta",
  tags: ["公共基础服务"],
  summary: "获取服务元信息与标准时间",
  description:
    "返回当前开放服务版本号、服务端标准时间戳及签名允许时间偏移窗口，便于外部调用方同步时钟。",
  security: [],
  responses: {
    200: {
      description: "服务元信息与校准时间",
      content: {
        "application/json": {
          schema: MetaResponseSchema,
          example: {
            data: {
              service: "open-api",
              apiVersion: "v1",
              serverTime: "2026-12-25T02:30:00.000Z",
              unixTimestamp: 1798165800,
              signatureWindowSeconds: 300,
            },
          },
        },
      },
    },
    429: createErrorResponse(
      "触发限流",
      429,
      "Too many requests, please try again later",
    ),
    500: createErrorResponse("服务内部错误", 500, "Internal server error"),
  },
});
