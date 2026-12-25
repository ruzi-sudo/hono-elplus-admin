import { z } from "@hono/zod-openapi";
import {
  DEFAULT_ANNOUNCEMENT_LIMIT,
  DEFAULT_ANNOUNCEMENT_PAGE,
  MAX_ANNOUNCEMENT_LIMIT,
  MAX_ANNOUNCEMENT_PAGE,
} from "../../common/constants";
import { toMarkdownEnumTable } from "../../common/openapi-helpers";
import { PaginationMetaSchema } from "../../common/schemas";

export const ANNOUNCEMENT_CATEGORIES = [
  "service",
  "maintenance",
  "security",
] as const;

export type AnnouncementCategory = (typeof ANNOUNCEMENT_CATEGORIES)[number];

const CATEGORY_ENUM_DESC = toMarkdownEnumTable("公告分类", [
  { value: "service", label: "平台服务公告" },
  { value: "maintenance", label: "计划维护通知" },
  { value: "security", label: "安全加固与合规通告" },
]);

export const ListAnnouncementsQuerySchema = z
  .object({
    category: z.enum(ANNOUNCEMENT_CATEGORIES).optional().openapi({
      description: CATEGORY_ENUM_DESC,
      example: "service",
    }),
    page: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_ANNOUNCEMENT_PAGE)
      .default(DEFAULT_ANNOUNCEMENT_PAGE)
      .openapi({
        type: "integer",
        description: "页码（从 1 开始，最大 1000）",
        example: 1,
      }),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_ANNOUNCEMENT_LIMIT)
      .default(DEFAULT_ANNOUNCEMENT_LIMIT)
      .openapi({
        type: "integer",
        description: "每页返回条数（1-50，默认 10）",
        example: 10,
      }),
  })
  .strict()
  .openapi("ListAnnouncementsQuery");

export const AnnouncementItemSchema = z
  .object({
    id: z.string().openapi({
      description: "公告唯一编号",
      example: "ann-2026-001",
    }),
    category: z.enum(ANNOUNCEMENT_CATEGORIES).openapi({
      description: CATEGORY_ENUM_DESC,
      example: "service",
    }),
    title: z.string().openapi({
      description: "公告标题",
      example: "Open API v1 公共服务上线说明",
    }),
    summary: z.string().openapi({
      description: "公告内容摘要",
      example: "提供标准 RESTful 公共查询接口与 HMAC-SHA256 签名接入能力。",
    }),
    publishedAt: z.string().openapi({
      description: "发布时间（UTC ISO 8601）",
      example: "2026-12-25T00:00:00.000Z",
    }),
  })
  .openapi("OpenApiAnnouncementItem");

export const ListAnnouncementsResponseSchema = z
  .object({
    data: z.array(AnnouncementItemSchema).openapi({
      description: "当前页公告列表",
    }),
    pagination: PaginationMetaSchema,
  })
  .openapi("ListAnnouncementsResponse");
