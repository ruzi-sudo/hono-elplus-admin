import { z } from "@hono/zod-openapi";
import { PaginationQuerySchema } from "../../common/schemas";
export {
  ApiPermissionSchema,
  CreateApiPermissionSchema,
  UpdateApiPermissionSchema
} from "@hono-elplus-admin/shared/validation";

const optionalNumber = z.preprocess(
  v => (v === "" || v === null || v === undefined ? undefined : Number(v)),
  z.coerce.number().optional()
);

export const ListRolesQuerySchema = PaginationQuerySchema.extend({
  name: z.string().optional().openapi({ example: "超级管理员" }),
  status: optionalNumber.openapi({ example: 1 }),
  code: z
    .union([z.string(), z.array(z.string())])
    .optional()
    .openapi({ example: "admin" }),
  sortBy: z.enum(["createTime"]).optional().openapi({ example: "createTime" }),
  sortOrder: z.enum(["asc", "desc"]).optional().openapi({ example: "desc" })
});

export const RoleMenuIdsSchema = z.object({
  id: z.number().positive().int().openapi({ example: 1 })
});

export const SaveRoleMenuSchema = z.object({
  id: z.number().positive().int().openapi({ example: 1 }),
  menuIds: z.array(z.number().positive().int()).max(5000),
  homePageId: z.number().positive().int().nullable().openapi({ example: 2 })
});
export const SaveRoleApiPermissionsSchema = z.object({
  id: z.number().positive().int().openapi({ example: 1 }),
  apiPermissionIds: z.array(z.number().positive().int()).max(5000)
});
