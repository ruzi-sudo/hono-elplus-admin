import { z } from "@hono/zod-openapi";
import {
  DEFAULT_PAGE,
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
} from "./constants";

export const ErrorResponseSchema = z
  .object({
    code: z
      .number()
      .int()
      .openapi({ description: "标准 HTTP 错误状态码", example: 400 }),
    message: z.string().openapi({
      description: "英文错误说明",
      example: "Malformed JSON in request body",
    }),
  })
  .openapi({ description: "标准错误响应结构（不包含 data 字段）" });

export const PaginationSchema = z
  .object({
    page: z
      .number()
      .int()
      .min(1)
      .openapi({ description: "当前页码（从 1 开始）", example: 1 }),
    limit: z
      .number()
      .int()
      .min(1)
      .max(MAX_PAGE_LIMIT)
      .openapi({ description: "每页条数", example: 20 }),
    total: z
      .number()
      .int()
      .min(0)
      .openapi({ description: "符合条件的总记录数", example: 42 }),
    totalPages: z
      .number()
      .int()
      .min(0)
      .openapi({ description: "总页数", example: 3 }),
    hasNext: z
      .boolean()
      .openapi({ description: "是否存在下一页", example: true }),
    hasPrev: z
      .boolean()
      .openapi({ description: "是否存在上一页", example: false }),
  })
  .openapi({ description: "分页元信息" });

export type Pagination = z.infer<typeof PaginationSchema>;

export function buildPagination(
  page: number,
  limit: number,
  total: number,
): Pagination {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
}

export function createDataResponseSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    data: dataSchema.openapi({ description: "业务数据载荷" }),
  });
}

export function createPaginatedResponseSchema<T extends z.ZodTypeAny>(
  itemSchema: T,
) {
  return z.object({
    data: z.array(itemSchema).openapi({ description: "当前页数据列表" }),
    pagination: PaginationSchema.openapi({ description: "分页元信息" }),
  });
}

export const IdDataSchema = z.object({
  id: z
    .number()
    .int()
    .positive()
    .openapi({ description: "新建资源 ID", example: 18 }),
});

export const PaginationQueryFields = {
  page: z
    .preprocess(
      (value) =>
        value === "" || value === null || value === undefined
          ? undefined
          : value,
      z.coerce.number().int().min(1).default(DEFAULT_PAGE),
    )
    .openapi({ type: "integer", description: "页码，从 1 开始", example: 1 }),
  limit: z
    .preprocess(
      (value) =>
        value === "" || value === null || value === undefined
          ? undefined
          : value,
      z.coerce
        .number()
        .int()
        .min(1)
        .max(MAX_PAGE_LIMIT)
        .default(DEFAULT_PAGE_LIMIT),
    )
    .openapi({
      type: "integer",
      description: `每页条数（1-${MAX_PAGE_LIMIT}，默认 ${DEFAULT_PAGE_LIMIT}）`,
      example: 20,
    }),
};

const EMAIL_FORMAT_SCHEMA = z.string().email();

/**
 * 可选邮箱字段：允许留空字符串清空邮箱，非空时严格校验邮箱格式与 128 位上限；
 * OpenAPI 中导出为单一 string(email) 类型，避免 `.or(z.literal(""))` 生成多余的 anyOf 下拉选项。
 */
export function optionalEmailField(description: string, example: string) {
  return z
    .string()
    .trim()
    .max(128)
    .refine(
      (value) => value === "" || EMAIL_FORMAT_SCHEMA.safeParse(value).success,
      "Invalid email",
    )
    .optional()
    .openapi({
      type: "string",
      format: "email",
      maxLength: 128,
      description,
      example,
    });
}

export function optionalIntQuery(
  description: string,
  options?: { min?: number; max?: number; example?: number },
) {
  let numSchema = z.coerce.number().int();
  if (options?.min !== undefined) numSchema = numSchema.min(options.min);
  if (options?.max !== undefined) numSchema = numSchema.max(options.max);
  return z
    .preprocess(
      (value) =>
        value === "" || value === null || value === undefined
          ? undefined
          : value,
      numSchema.optional(),
    )
    .openapi({
      type: "integer",
      description,
      ...(options?.example !== undefined ? { example: options.example } : {}),
    });
}

export function optionalIsoDateQuery(
  description: string,
  example = "2026-12-24T00:00:00.000Z",
) {
  return z
    .preprocess(
      (value) =>
        value === "" || value === null || value === undefined
          ? undefined
          : value,
      z
        .string()
        .trim()
        .refine(
          (value) => !Number.isNaN(Date.parse(value)),
          "Must be a valid ISO 8601 timestamp",
        )
        .optional(),
    )
    .openapi({ type: "string", format: "date-time", description, example });
}

export function positiveIntParam(description: string, example = 1) {
  return z.object({
    id: z.coerce
      .number()
      .int()
      .positive()
      .openapi({ description, example }),
  });
}

export function toIsoTimestamp(
  value: Date | string | number | null | undefined,
): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" || typeof value === "number") {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) return parsed.toISOString();
  }
  return new Date(0).toISOString();
}

function createErrorResponse(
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
  } as const;
}

export const errorContent = {
  "application/json": { schema: ErrorResponseSchema },
} as const;

export const BadRequestResponse = createErrorResponse(
  "请求参数不合法、JSON 语法错误或违反业务前置规则",
  400,
  "Malformed JSON in request body",
);

export const UnauthorizedResponse = createErrorResponse(
  "未认证、凭据无效或当前会话已过期",
  401,
  "Authentication required",
);

export const ForbiddenResponse = createErrorResponse(
  "当前账号无权访问目标资源或触发 CSRF 安全拦截",
  403,
  "Missing API permission: GET /users",
);

export const NotFoundResponse = createErrorResponse(
  "请求的目标资源不存在",
  404,
  "Resource not found",
);

export const ConflictResponse = createErrorResponse(
  "资源唯一性冲突、状态占用冲突或并发版本过期",
  409,
  "Resource already exists",
);

export const ValidationErrorResponse = createErrorResponse(
  "请求路径、查询参数或请求体未通过 Schema 字段校验",
  422,
  "Invalid input: the field username (Required)",
);

export const TooManyRequestsResponse = createErrorResponse(
  "请求过于频繁，已触发限流保护",
  429,
  "Too many sign-in attempts, please try again later",
);

export const InternalErrorResponse = createErrorResponse(
  "服务端内部处理异常",
  500,
  "Internal server error",
);

export const ServiceUnavailableResponse = createErrorResponse(
  "底层会话存储或依赖服务暂不可用",
  503,
  "Failed to persist session credentials, please try again",
);
