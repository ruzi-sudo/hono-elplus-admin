import { z } from "@hono/zod-openapi";

export const ErrorResponseSchema = z.object({
  code: z.number(),
  msg: z.string(),
  msgParams: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
  errors: z.array(z.object({ field: z.string(), code: z.string(), msg: z.string() })).optional(),
  requestId: z.string(),
  data: z.null()
});

export const ForbiddenResponse = {
  description: "无权执行此操作",
  content: { "application/json": { schema: ErrorResponseSchema } }
} as const;

export const PaginationQuerySchema = z.object({
  pageNum: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(200).default(10)
});

/**
 * 构造统一成功响应 Schema
 */
export function createSuccessSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    code: z.number().default(0),
    msg: z.string(),
    requestId: z.string(),
    msgParams: z.record(z.string(), z.union([z.string(), z.number()])).optional(),
    data: dataSchema
  });
}

/** Declare the JSON response used by a successful route. */
export function successResponse<T extends z.ZodTypeAny>(description: string, dataSchema: T) {
  return {
    description,
    content: { "application/json": { schema: createSuccessSchema(dataSchema) } }
  } as const;
}

/** Standard paginated payload; row ownership remains with the feature schema. */
export function pageSchema<T extends z.ZodTypeAny>(row: T) {
  return z.object({
    list: z.array(row),
    total: z.number(),
    pageSize: z.number(),
    currentPage: z.number()
  });
}
