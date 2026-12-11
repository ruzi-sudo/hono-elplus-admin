import { z } from "@hono/zod-openapi";

/** Role list projection. */
export const RoleListItemSchema = z.object({
  id: z.number(),
  name: z.string(),
  code: z.string(),
  status: z.number(),
  remark: z.string(),
  createTime: z.number(),
  updateTime: z.number()
});

/** Public API permission catalog entry. */
export const ApiPermissionSchema = z.object({
  id: z.number(),
  code: z.string(),
  name: z.string(),
  module: z.string(),
  method: z.string(),
  path: z.string(),
  description: z.string().nullable(),
  sort: z.number().nullable(),
  status: z.number().nullable(),
  assignable: z.boolean()
});
