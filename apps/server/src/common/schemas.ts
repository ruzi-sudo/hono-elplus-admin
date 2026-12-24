import * as z from "zod";
import {
  DEFAULT_PAGE,
  DEFAULT_PAGE_LIMIT,
  MAX_PAGE_LIMIT,
} from "./constants";

export const ErrorResponseSchema = z.object({
  code: z.number().int().describe("Standard HTTP status code"),
  message: z.string().describe("Human-readable error summary"),
});

export const PaginationSchema = z.object({
  page: z.number().int().min(1).describe("Current page number"),
  limit: z.number().int().min(1).max(MAX_PAGE_LIMIT).describe("Items per page"),
  total: z.number().int().min(0).describe("Total matching items"),
  totalPages: z.number().int().min(0).describe("Total number of pages"),
  hasNext: z.boolean().describe("Whether a next page exists"),
  hasPrev: z.boolean().describe("Whether a previous page exists"),
});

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
    data: dataSchema.describe("Response payload"),
  });
}

export function createPaginatedResponseSchema<T extends z.ZodTypeAny>(
  itemSchema: T,
) {
  return z.object({
    data: z.array(itemSchema).describe("Collection items"),
    pagination: PaginationSchema.describe("Pagination metadata"),
  });
}

export const IdDataSchema = z.object({
  id: z.number().int().positive().describe("Created resource identifier"),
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
    .describe("Page number, starts at 1"),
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
    .describe(`Items per page (1-${MAX_PAGE_LIMIT})`),
};

export function optionalIntQuery(
  description: string,
  options?: { min?: number; max?: number },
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
    .describe(description);
}

export function optionalIsoDateQuery(description: string) {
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
    .describe(description);
}

export function positiveIntParam(description: string) {
  return z.object({
    id: z.coerce.number().int().positive().describe(description),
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

export const errorContent = {
  "application/json": { schema: ErrorResponseSchema },
} as const;

export const BadRequestResponse = {
  description: "Invalid request parameters",
  content: errorContent,
} as const;

export const UnauthorizedResponse = {
  description: "Authentication required or session expired",
  content: errorContent,
} as const;

export const ForbiddenResponse = {
  description: "Insufficient permissions for this action",
  content: errorContent,
} as const;

export const NotFoundResponse = {
  description: "Requested resource not found",
  content: errorContent,
} as const;

export const ConflictResponse = {
  description: "Resource state or uniqueness conflict",
  content: errorContent,
} as const;

export const ValidationErrorResponse = {
  description: "Request validation failed",
  content: errorContent,
} as const;

export const TooManyRequestsResponse = {
  description: "Rate limit exceeded",
  content: errorContent,
} as const;

export const InternalErrorResponse = {
  description: "Internal server error",
  content: errorContent,
} as const;

export const ServiceUnavailableResponse = {
  description: "Service temporarily unavailable",
  content: errorContent,
} as const;
