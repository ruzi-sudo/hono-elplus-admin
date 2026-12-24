import * as z from "zod";
import {
  isStrongPassword,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_MESSAGE,
} from "../../auth";
import { MAX_BATCH_DELETE_IDS } from "../../common/constants";
import {
  createDataResponseSchema,
  createPaginatedResponseSchema,
  IdDataSchema,
  optionalIntQuery,
  PaginationQueryFields,
  positiveIntParam,
} from "../../common/schemas";

export const UserIdParamSchema = positiveIntParam("Target user ID");

export const ListUsersQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .describe("Search keyword for username or email"),
  username: z.string().trim().max(64).optional().describe("Filter by username"),
  email: z.string().trim().max(128).optional().describe("Filter by email address"),
  status: optionalIntQuery("Account status (0 disabled, 1 enabled)", {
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

export const CreateUserBodySchema = z.object({
  username: z.string().trim().min(2).max(64).describe("Unique account username"),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH)
    .max(PASSWORD_MAX_LENGTH)
    .refine(isStrongPassword, PASSWORD_POLICY_MESSAGE)
    .describe("Initial account password"),
  email: z
    .string()
    .trim()
    .email()
    .max(128)
    .or(z.literal(""))
    .optional()
    .describe("User email address"),
  status: z.coerce
    .number()
    .int()
    .min(0)
    .max(1)
    .optional()
    .describe("Account status (0 disabled, 1 enabled)"),
  singleSession: z.coerce
    .number()
    .int()
    .min(0)
    .max(1)
    .optional()
    .describe("Single-device login (0 disabled, 1 enabled)"),
  roleId: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe("Assigned role ID"),
  remark: z.string().max(255).optional().describe("Optional user note"),
});

export const UpdateUserBodySchema = z.object({
  username: z
    .string()
    .trim()
    .min(2)
    .max(64)
    .optional()
    .describe("Updated account username"),
  email: z
    .string()
    .trim()
    .email()
    .max(128)
    .or(z.literal(""))
    .optional()
    .describe("Updated email address"),
  status: z.coerce
    .number()
    .int()
    .min(0)
    .max(1)
    .optional()
    .describe("Account status (0 disabled, 1 enabled)"),
  singleSession: z.coerce
    .number()
    .int()
    .min(0)
    .max(1)
    .optional()
    .describe("Single-device login (0 disabled, 1 enabled)"),
  roleId: z
    .number()
    .int()
    .positive()
    .nullable()
    .optional()
    .describe("Updated assigned role ID"),
  remark: z.string().max(255).optional().describe("Updated user note"),
});

export const BatchDeleteUsersBodySchema = z.object({
  ids: z
    .array(z.number().int().positive())
    .max(MAX_BATCH_DELETE_IDS)
    .describe("User IDs to delete"),
});

export const ResetUserPasswordBodySchema = z.object({
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH)
    .max(PASSWORD_MAX_LENGTH)
    .refine(isStrongPassword, PASSWORD_POLICY_MESSAGE)
    .describe("New account password"),
});

export const UserItemSchema = z.object({
  id: z.number().int().positive().describe("User ID"),
  username: z.string().describe("Account username"),
  email: z.string().describe("User email address"),
  status: z.number().int().describe("Account status (0 disabled, 1 enabled)"),
  singleSession: z
    .number()
    .int()
    .describe("Single-device login (0 disabled, 1 enabled)"),
  roleId: z.number().int().positive().nullable().describe("Assigned role ID"),
  roleCode: z.string().describe("Assigned role code"),
  roleName: z.string().describe("Assigned role display name"),
  remark: z.string().describe("Optional user note"),
  createdAt: z.string().describe("Creation ISO 8601 UTC timestamp"),
});

export const ListUsersResponseSchema =
  createPaginatedResponseSchema(UserItemSchema);
export const UserDetailResponseSchema = createDataResponseSchema(UserItemSchema);
export const CreateUserResponseSchema = createDataResponseSchema(IdDataSchema);
