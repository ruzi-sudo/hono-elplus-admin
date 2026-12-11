/**
 * API 契约与类型入口
 * 通过 pnpm api:check 同步两套服务契约；生成类型不替代运行时校验。
 */
export type { ApiResult, PaginationQuery, PaginationResult } from "@hono-elplus-admin/shared/api";
export type * from "./openapi.d.ts";
export type * as Server from "./server.d.ts";
