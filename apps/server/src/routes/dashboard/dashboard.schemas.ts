import * as z from "zod";
import {
  isStrongPassword,
  PASSWORD_LEGACY_MIN_LENGTH,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  PASSWORD_POLICY_MESSAGE,
} from "../../auth";
import { createDataResponseSchema } from "../../common/schemas";

export const UpdateProfileBodySchema = z.object({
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
  remark: z
    .string()
    .max(255)
    .optional()
    .describe("Updated profile bio or note"),
});

export const ChangeProfilePasswordBodySchema = z.object({
  currentPassword: z
    .string()
    .min(PASSWORD_LEGACY_MIN_LENGTH)
    .max(PASSWORD_MAX_LENGTH)
    .describe("Current account password"),
  password: z
    .string()
    .min(PASSWORD_MIN_LENGTH)
    .max(PASSWORD_MAX_LENGTH)
    .refine(isStrongPassword, PASSWORD_POLICY_MESSAGE)
    .describe("New account password"),
});

export const DashboardCardSchema = z.object({
  index: z.number().int().positive().describe("Card index"),
  isSetup: z.boolean().describe("Whether service is configured"),
  type: z.number().int().positive().describe("Card category type"),
  banner: z.string().describe("Card banner image URL"),
  name: z.string().describe("Card title"),
  description: z.string().describe("Card summary"),
});

export const MapPointSchema = z.object({
  plateNumber: z.string().describe("Vehicle plate number"),
  driver: z.string().describe("Driver display name"),
  orientation: z.number().int().describe("Heading angle in degrees"),
  lng: z.number().describe("Longitude coordinate"),
  lat: z.number().describe("Latitude coordinate"),
});

export const ProfileSchema = z.object({
  id: z.number().int().positive().describe("User ID"),
  username: z.string().describe("Account username"),
  email: z.string().describe("User email address"),
  status: z.number().int().describe("Account status (0 disabled, 1 enabled)"),
  remark: z.string().describe("Profile remark"),
  roleIds: z.array(z.number().int().positive()).describe("Assigned role IDs"),
  roles: z.array(z.string()).describe("Assigned role codes"),
  roleNames: z.array(z.string()).describe("Assigned role display names"),
  description: z.string().describe("Profile description"),
});

export const DashboardCardsResponseSchema = createDataResponseSchema(
  z.array(DashboardCardSchema),
);
export const MapPointsResponseSchema = createDataResponseSchema(
  z.array(MapPointSchema),
);
export const ProfileResponseSchema = createDataResponseSchema(ProfileSchema);
