import { z } from "@hono/zod-openapi";

export const ErrorResponseSchema = z
  .object({
    code: z
      .number()
      .int()
      .openapi({ description: "HTTP 状态码", example: 401 }),
    message: z.string().openapi({
      description: "英文错误原因描述",
      example: "Invalid request signature",
    }),
  })
  .openapi("OpenApiErrorResponse");

export const PaginationMetaSchema = z
  .object({
    page: z.number().int().openapi({ description: "当前页码", example: 1 }),
    limit: z
      .number()
      .int()
      .openapi({ description: "每页返回条数", example: 10 }),
    total: z
      .number()
      .int()
      .openapi({ description: "匹配记录总数", example: 3 }),
    totalPages: z.number().int().openapi({ description: "总页数", example: 1 }),
    hasNext: z
      .boolean()
      .openapi({ description: "是否存在下一页", example: false }),
    hasPrev: z
      .boolean()
      .openapi({ description: "是否存在上一页", example: false }),
  })
  .openapi("OpenApiPaginationMeta");

export function buildPagination(total: number, page: number, limit: number) {
  const safeTotal = Math.max(0, Math.floor(total));
  const safeLimit = Math.max(1, Math.floor(limit));
  const safePage = Math.max(1, Math.floor(page));
  const totalPages = safeTotal === 0 ? 0 : Math.ceil(safeTotal / safeLimit);
  return {
    page: safePage,
    limit: safeLimit,
    total: safeTotal,
    totalPages,
    hasNext: safePage < totalPages,
    hasPrev: safePage > 1 && totalPages > 0,
  };
}

export function createErrorResponse(
  description: string,
  code: number,
  message: string,
) {
  return {
    description,
    content: {
      "application/json": {
        schema: ErrorResponseSchema,
        example: { code, message },
      },
    },
  };
}
