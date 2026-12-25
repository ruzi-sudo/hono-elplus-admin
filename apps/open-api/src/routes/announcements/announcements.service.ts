import { buildPagination } from "../../common/schemas";
import type { AnnouncementCategory } from "./announcements.schema";

export interface PublicAnnouncement {
  id: string;
  category: AnnouncementCategory;
  title: string;
  summary: string;
  publishedAt: string;
}

const PUBLIC_ANNOUNCEMENTS: readonly PublicAnnouncement[] = [
  {
    id: "ann-2026-001",
    category: "service",
    title: "Open API v1 公共服务上线说明",
    summary: "提供标准 RESTful 公共查询接口与 HMAC-SHA256 签名接入能力。",
    publishedAt: "2026-12-25T00:00:00.000Z",
  },
  {
    id: "ann-2026-002",
    category: "security",
    title: "开放接口签名防重放安全基线公告",
    summary:
      "受保护端点统一要求 X-App-Timestamp 与一次性 X-App-Nonce，并强制校验请求体 SHA-256 摘要。",
    publishedAt: "2026-12-24T12:00:00.000Z",
  },
  {
    id: "ann-2026-003",
    category: "maintenance",
    title: "例行维护窗口说明",
    summary:
      "每周日 02:00-03:00 UTC 进行只读缓存与基础设施巡检，期间请做好幂等重试。",
    publishedAt: "2026-12-20T08:00:00.000Z",
  },
];

export function listPublicAnnouncements(params: {
  category?: AnnouncementCategory;
  page: number;
  limit: number;
}) {
  const filtered = params.category
    ? PUBLIC_ANNOUNCEMENTS.filter((item) => item.category === params.category)
    : PUBLIC_ANNOUNCEMENTS;

  const start = (params.page - 1) * params.limit;
  const data = filtered.slice(start, start + params.limit);
  const pagination = buildPagination(
    filtered.length,
    params.page,
    params.limit,
  );

  return { data, pagination };
}
