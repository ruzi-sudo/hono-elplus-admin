import { z } from "zod";

/** API permission fields shared by editing and request validation. */
export const ApiPermissionSchema = z.object({
  id: z.number().positive().int().optional(),
  code: z.string().min(1).max(128),
  name: z.string().min(1).max(128),
  module: z.string().min(1).max(64),
  method: z.string().min(1).max(16),
  path: z.string().min(1).max(255),
  description: z.string().max(255).optional(),
  sort: z.coerce.number().int().optional(),
  status: z.coerce.number().int().min(0).max(1).optional()
});
/** API permission creation request. */
export const CreateApiPermissionSchema = ApiPermissionSchema.omit({ id: true });
/** API permission update request. */
export const UpdateApiPermissionSchema = ApiPermissionSchema.partial().extend({
  id: z.number().positive().int()
});
