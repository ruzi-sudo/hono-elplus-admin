import { z } from "zod";

/** Shared editable role fields. */
export const RoleFieldsSchema = z.object({
  name: z.string().min(1).max(64),
  code: z.string().min(1).max(64),
  status: z.coerce.number().int().min(0).max(1).optional(),
  remark: z.string().optional()
});
/** Role creation request. */
export const CreateRoleSchema = RoleFieldsSchema;
/** Role update request. */
export const UpdateRoleSchema = RoleFieldsSchema.partial().extend({ id: z.number() });
