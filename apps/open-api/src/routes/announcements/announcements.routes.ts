import { createRoute } from "@hono/zod-openapi";
import { createErrorResponse } from "../../common/schemas";
import {
  ListAnnouncementsQuerySchema,
  ListAnnouncementsResponseSchema,
} from "./announcements.schema";

export const listAnnouncementsRoute = createRoute({
  method: "get",
  path: "/announcements",
  tags: ["公共信息服务"],
  summary: "分页查询平台公开公告",
  description:
    "公开只读列表接口范例，支持按分类筛选与严格上限分页查询平台对外公告信息。",
  security: [],
  request: {
    query: ListAnnouncementsQuerySchema,
  },
  responses: {
    200: {
      description: "公告分页结果",
      content: {
        "application/json": {
          schema: ListAnnouncementsResponseSchema,
          example: {
            data: [
              {
                id: "ann-2026-001",
                category: "service",
                title: "Open API v1 公共服务上线说明",
                summary:
                  "提供标准 RESTful 公共查询接口与 HMAC-SHA256 签名接入能力。",
                publishedAt: "2026-12-25T00:00:00.000Z",
              },
            ],
            pagination: {
              page: 1,
              limit: 10,
              total: 1,
              totalPages: 1,
              hasNext: false,
              hasPrev: false,
            },
          },
        },
      },
    },
    422: createErrorResponse(
      "查询参数校验失败",
      422,
      "Invalid input: the field limit (Number must be less than or equal to 50)",
    ),
    429: createErrorResponse(
      "触发限流",
      429,
      "Too many requests, please try again later",
    ),
    500: createErrorResponse("服务内部错误", 500, "Internal server error"),
  },
});
