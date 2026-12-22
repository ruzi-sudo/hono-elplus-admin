import * as z from "zod";
import {
  createDataResponseSchema,
  createPaginatedResponseSchema,
  IdDataSchema,
  optionalIntQuery,
  PaginationQueryFields,
  positiveIntParam,
} from "../../common/schemas";

export const RoleIdParamSchema = positiveIntParam("Target role ID");
export const ApiPermissionIdParamSchema = positiveIntParam(
  "Target API permission ID",
);

export const ListRolesQuerySchema = z.object({
  name: z.string().trim().max(64).optional().describe("Filter by role name"),
  code: z
    .string()
    .trim()
    .max(255)
    .optional()
    .describe("Filter by role code or comma-separated codes"),
  status: optionalIntQuery("Role status (0 disabled, 1 enabled)", {
    min: 0,
    max: 1,
  }),
  sort: z
    .string()
    .trim()
    .max(32)
    .optional()
    .describe("Sort field and order (e.g. createdAt,desc)"),
  ...PaginationQueryFields,
});

export const CreateRoleBodySchema = z.object({
  name: z.string().trim().min(1).max(64).describe("Role display name"),
  code: z.string().trim().min(1).max(64).describe("Unique role identifier code"),
  status: z.coerce
    .number()
    .int()
    .min(0)
    .max(1)
    .optional()
    .describe("Role status (0 disabled, 1 enabled)"),
  remark: z.string().max(255).optional().describe("Optional role description"),
});

export const UpdateRoleBodySchema = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .optional()
    .describe("Updated role display name"),
  code: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .optional()
    .describe("Updated role identifier code"),
  status: z.coerce
    .number()
    .int()
    .min(0)
    .max(1)
    .optional()
    .describe("Role status (0 disabled, 1 enabled)"),
  remark: z
    .string()
    .max(255)
    .optional()
    .describe("Updated role description"),
});

export const SaveRoleMenusBodySchema = z.object({
  menuIds: z
    .array(z.number().int().positive())
    .max(5000)
    .describe("Granted menu and button IDs"),
  homePageId: z
    .number()
    .int()
    .positive()
    .nullable()
    .describe("Default home page menu ID or null"),
});

export const SaveRoleApiPermissionsBodySchema = z.object({
  apiPermissionIds: z
    .array(z.number().int().positive())
    .max(5000)
    .describe("Granted API permission IDs"),
});

const HTTP_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
] as const;

const HttpMethodSchema = z
  .preprocess(
    (value) => (typeof value === "string" ? value.trim().toUpperCase() : value),
    z.enum(HTTP_METHODS),
  )
  .describe("HTTP method (e.g. GET, POST, PATCH)");

const OptionalHttpMethodSchema = z
  .preprocess(
    (value) =>
      value === undefined
        ? undefined
        : typeof value === "string"
          ? value.trim().toUpperCase()
          : value,
    z.enum(HTTP_METHODS).optional(),
  )
  .describe("Updated HTTP method");

export const CreateApiPermissionBodySchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .describe("Unique API permission code"),
  name: z.string().trim().min(1).max(128).describe("API permission display name"),
  module: z.string().trim().min(1).max(64).describe("Owning module name"),
  method: HttpMethodSchema,
  path: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^\/[^\s]*$/, "Path must start with / and have no spaces")
    .describe("Normalized endpoint path (e.g. /users/:id)"),
  description: z
    .string()
    .max(255)
    .optional()
    .describe("Optional endpoint permission notes"),
  sort: z.coerce
    .number()
    .int()
    .optional()
    .describe("Display sort order"),
  status: z.coerce
    .number()
    .int()
    .min(0)
    .max(1)
    .optional()
    .describe("Permission status (0 disabled, 1 enabled)"),
});

export const UpdateApiPermissionBodySchema = z.object({
  code: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .optional()
    .describe("Updated API permission code"),
  name: z
    .string()
    .trim()
    .min(1)
    .max(128)
    .optional()
    .describe("Updated permission display name"),
  module: z
    .string()
    .trim()
    .min(1)
    .max(64)
    .optional()
    .describe("Updated owning module name"),
  method: OptionalHttpMethodSchema,
  path: z
    .string()
    .trim()
    .min(1)
    .max(255)
    .regex(/^\/[^\s]*$/, "Path must start with / and have no spaces")
    .optional()
    .describe("Updated normalized endpoint path"),
  description: z
    .string()
    .max(255)
    .optional()
    .describe("Updated endpoint permission notes"),
  sort: z.coerce
    .number()
    .int()
    .optional()
    .describe("Updated display sort order"),
  status: z.coerce
    .number()
    .int()
    .min(0)
    .max(1)
    .optional()
    .describe("Permission status (0 disabled, 1 enabled)"),
});

export const RoleItemSchema = z.object({
  id: z.number().int().positive().describe("Role ID"),
  name: z.string().describe("Role display name"),
  code: z.string().describe("Role identifier code"),
  status: z.number().int().describe("Role status (0 disabled, 1 enabled)"),
  remark: z.string().describe("Role description"),
  createdAt: z.string().describe("Creation ISO 8601 UTC timestamp"),
  updatedAt: z.string().describe("Last update ISO 8601 UTC timestamp"),
});

export const RoleOptionSchema = z.object({
  id: z.number().int().positive().describe("Role ID"),
  name: z.string().describe("Role display name"),
});

export const ApiPermissionRoleSchema = z.object({
  id: z.number().int().positive().describe("Role ID"),
  name: z.string().describe("Role display name"),
  code: z.string().describe("Role identifier code"),
  status: z.number().int().describe("Role status (0 disabled, 1 enabled)"),
});

export const ApiPermissionItemSchema = z.object({
  id: z.number().int().positive().describe("API permission ID"),
  code: z.string().describe("API permission code"),
  name: z.string().describe("API permission display name"),
  module: z.string().describe("Owning module name"),
  method: z.string().describe("HTTP method"),
  path: z.string().describe("Normalized endpoint path"),
  description: z.string().nullable().describe("Endpoint permission notes"),
  sort: z.number().int().nullable().describe("Display sort order"),
  status: z.number().int().nullable().describe("Permission status"),
  assignable: z.boolean().describe("Whether current user can assign it"),
});

export const RoleMenuGrantsSchema = z.object({
  menuIds: z.array(z.number().int().positive()).describe("Granted menu IDs"),
  homePageId: z
    .number()
    .int()
    .positive()
    .nullable()
    .describe("Configured role home page ID"),
});

export const RoleApiPermissionGrantsSchema = z.object({
  apiPermissionIds: z
    .array(z.number().int().positive())
    .describe("Granted API permission IDs"),
});

export const ListRolesResponseSchema =
  createPaginatedResponseSchema(RoleItemSchema);
export const RoleDetailResponseSchema = createDataResponseSchema(RoleItemSchema);
export const CreateRoleResponseSchema = createDataResponseSchema(IdDataSchema);
export const RoleOptionsResponseSchema = createDataResponseSchema(
  z.array(RoleOptionSchema),
);
export const RoleMenusResponseSchema =
  createDataResponseSchema(RoleMenuGrantsSchema);
export const RoleApiPermissionsResponseSchema = createDataResponseSchema(
  RoleApiPermissionGrantsSchema,
);
export const ApiPermissionsListResponseSchema = createDataResponseSchema(
  z.array(ApiPermissionItemSchema),
);
export const ApiPermissionRolesResponseSchema = createDataResponseSchema(
  z.array(ApiPermissionRoleSchema),
);
export const CreateApiPermissionResponseSchema =
  createDataResponseSchema(IdDataSchema);
export const ApiPermissionDetailResponseSchema = createDataResponseSchema(
  ApiPermissionItemSchema.omit({ assignable: true }),
);
