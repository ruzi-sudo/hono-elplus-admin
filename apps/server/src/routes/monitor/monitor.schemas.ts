import { z } from "@hono/zod-openapi";
import { PaginationQuerySchema } from "../../common/schemas";

const optionalNumber = z.preprocess(
  v => (v === "" || v === null || v === undefined ? undefined : Number(v)),
  z.coerce.number().optional()
);

const ListQueryBaseSchema = {
  username: z.string().optional(),
  status: optionalNumber,
  module: z.string().optional(),
  sortOrder: z.enum(["asc", "desc"]).optional().openapi({ example: "desc" })
};

export const OnlineListQuerySchema = PaginationQuerySchema.extend({
  ...ListQueryBaseSchema,
  sortBy: z.enum(["loginTime"]).optional().openapi({ example: "loginTime" })
});

export const LoginListQuerySchema = PaginationQuerySchema.extend({
  ...ListQueryBaseSchema,
  sortBy: z.enum(["loginTime"]).optional().openapi({ example: "loginTime" })
});

export const SystemListQuerySchema = PaginationQuerySchema.extend({
  ...ListQueryBaseSchema,
  sortBy: z.enum(["requestTime"]).optional().openapi({ example: "requestTime" })
});

export const DetailQuerySchema = z.object({
  id: z.number().openapi({ example: 1 })
});
