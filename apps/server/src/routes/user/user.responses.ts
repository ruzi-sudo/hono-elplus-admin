import { z } from "@hono/zod-openapi";

/** User list projection, excluding password and authentication internals. */
export const UserListItemSchema = z.object({
  id: z.number(),
  username: z.string(),
  email: z.string(),
  status: z.number(),
  roleIds: z.array(z.number()),
  roles: z.array(z.string()),
  remark: z.string(),
  createTime: z.number()
});
