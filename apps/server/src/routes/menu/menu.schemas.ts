import * as z from "zod";
import { MAX_REORDER_MENU_IDS } from "../../common/constants";
import {
  createDataResponseSchema,
  IdDataSchema,
  positiveIntParam,
} from "../../common/schemas";
import {
  isSafeComponentPath,
  isSafeIconName,
  isSafeInternalPath,
  isSafeRouteName,
} from "../../service/menu-validation";

const optionalBinaryFlag = (description: string) =>
  z
    .preprocess(
      (value) => (typeof value === "boolean" ? (value ? 1 : 0) : value),
      z.coerce.number().int().min(0).max(1).optional(),
    )
    .describe(description);

export const MenuIdParamSchema = positiveIntParam("Target menu ID");

export const CreateMenuBodySchema = z.object({
  parentId: z.coerce
    .number()
    .int()
    .min(0)
    .optional()
    .describe("Parent menu ID (0 for root)"),
  menuType: z.coerce
    .number()
    .int()
    .min(0)
    .max(1)
    .default(0)
    .describe("Menu type (0 menu, 1 button)"),
  title: z.string().trim().min(1).max(128).describe("Menu title or i18n key"),
  name: z
    .string()
    .max(128)
    .refine(
      isSafeRouteName,
      "Route name must start with a letter and use alphanumeric, _ or -",
    )
    .optional()
    .describe("Unique route name"),
  path: z
    .string()
    .max(255)
    .refine(
      isSafeInternalPath,
      "Route path must be an internal path starting with /",
    )
    .optional()
    .describe("Frontend route path"),
  component: z
    .string()
    .max(255)
    .refine(
      isSafeComponentPath,
      "Component path must start with layout/ or views/ and end with .vue or .tsx",
    )
    .optional()
    .describe("Frontend view component path"),
  rank: z.coerce.number().int().optional().describe("Menu display order"),
  redirect: z
    .string()
    .max(255)
    .refine(
      isSafeInternalPath,
      "Redirect target must be an internal path starting with /",
    )
    .optional()
    .describe("Redirect target path"),
  icon: z
    .string()
    .max(64)
    .refine(
      isSafeIconName,
      "Menu icon must be a valid icon identifier without HTML or URLs",
    )
    .optional()
    .describe("Menu icon identifier"),
  extraIcon: z
    .string()
    .max(64)
    .refine(
      isSafeIconName,
      "Extra menu icon must be a valid icon identifier without HTML or URLs",
    )
    .optional()
    .describe("Secondary menu icon"),
  enterTransition: z
    .string()
    .max(64)
    .optional()
    .describe("Page enter animation name"),
  leaveTransition: z
    .string()
    .max(64)
    .optional()
    .describe("Page leave animation name"),
  activePath: z
    .string()
    .max(255)
    .refine(
      isSafeInternalPath,
      "Active path must be an internal path starting with /",
    )
    .optional()
    .describe("Highlighted sidebar menu path"),
  auths: z
    .string()
    .max(255)
    .optional()
    .describe("Button permission identifier"),
  keepAlive: optionalBinaryFlag("Cache page state (0 no, 1 yes)"),
  hiddenTag: optionalBinaryFlag("Hide in tab bar (0 no, 1 yes)"),
  fixedTag: optionalBinaryFlag("Pin in tab bar (0 no, 1 yes)"),
  showLink: optionalBinaryFlag("Show in sidebar (0 hidden, 1 visible)"),
  showParent: optionalBinaryFlag("Always show parent menu (0 no, 1 yes)"),
  status: optionalBinaryFlag("Menu status (0 disabled, 1 enabled)"),
});

export const UpdateMenuBodySchema = CreateMenuBodySchema.omit({
  menuType: true,
})
  .partial()
  .extend({
    menuType: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .describe("Menu type (0 menu, 1 button)"),
  });

export const ReorderMenusBodySchema = z.object({
  parentId: z.coerce
    .number()
    .int()
    .min(0)
    .describe("Parent menu ID (0 for root)"),
  orderedIds: z
    .array(z.number().int().positive())
    .min(1)
    .max(MAX_REORDER_MENU_IDS)
    .refine(
      (ids) => new Set(ids).size === ids.length,
      "Menu IDs must not contain duplicates",
    )
    .describe("Ordered sibling menu IDs"),
});

export const MenuItemSchema = z.object({
  id: z.number().int().positive().describe("Menu ID"),
  parentId: z.number().int().min(0).describe("Parent menu ID"),
  menuType: z.number().int().describe("Menu type (0 menu, 1 button)"),
  title: z.string().describe("Menu title or i18n key"),
  name: z.string().describe("Route name"),
  path: z.string().describe("Route path"),
  component: z.string().describe("Component path"),
  rank: z.number().int().nullable().describe("Display sort rank"),
  redirect: z.string().describe("Redirect target path"),
  icon: z.string().describe("Menu icon"),
  extraIcon: z.string().describe("Extra menu icon"),
  enterTransition: z.string().describe("Enter transition name"),
  leaveTransition: z.string().describe("Leave transition name"),
  activePath: z.string().describe("Active sidebar path"),
  auths: z.string().describe("Button permission identifier"),
  keepAlive: z.boolean().describe("Whether page is cached"),
  hiddenTag: z.boolean().describe("Whether tab is hidden"),
  fixedTag: z.boolean().describe("Whether tab is pinned"),
  showLink: z.boolean().describe("Whether menu link is visible"),
  showParent: z.boolean().describe("Whether parent menu is shown"),
  status: z.number().int().describe("Menu status (0 disabled, 1 enabled)"),
});

export const RoleMenuOptionSchema = z.object({
  id: z.number().int().positive().describe("Menu ID"),
  parentId: z.number().int().min(0).describe("Parent menu ID"),
  menuType: z.number().int().describe("Menu type (0 menu, 1 button)"),
  title: z.string().describe("Menu title or i18n key"),
  path: z.string().describe("Route path"),
  component: z.string().describe("Component path"),
  showLink: z.boolean().describe("Whether menu link is visible"),
  status: z.number().int().describe("Menu status (0 disabled, 1 enabled)"),
  assignable: z.boolean().describe("Whether current user can assign it"),
});

export const AsyncRouteItemSchema = z.object({
  path: z.string().describe("Route path"),
  name: z.string().optional().describe("Route name"),
  component: z.string().optional().describe("Component path"),
  redirect: z.string().optional().describe("Redirect target"),
  meta: z
    .object({
      icon: z.string().optional().describe("Route icon"),
      title: z.string().describe("Route title"),
      rank: z.number().int().optional().describe("Route sort rank"),
      showLink: z.boolean().describe("Whether shown in navigation"),
      keepAlive: z.boolean().describe("Whether route is cached"),
      hiddenTag: z.boolean().describe("Whether tab is hidden"),
      fixedTag: z.boolean().describe("Whether tab is pinned"),
      auths: z.array(z.string()).optional().describe("Button permissions"),
    })
    .describe("Frontend route metadata"),
  children: z
    .array(z.record(z.unknown()))
    .optional()
    .describe("Nested child routes"),
});

export const AsyncRoutesDataSchema = z.object({
  routes: z.array(AsyncRouteItemSchema).describe("Accessible dynamic routes"),
  forbiddenPaths: z
    .array(z.string())
    .describe("Active page paths denied to current user"),
  role: z.string().describe("Current active role code"),
  permissions: z.array(z.string()).describe("Current button permissions"),
  apiPermissions: z.array(z.string()).describe("Current API permission codes"),
  homePath: z.string().describe("Resolved role landing route"),
});

export const ListMenusResponseSchema = createDataResponseSchema(
  z.array(MenuItemSchema),
);
export const ListMenuOptionsResponseSchema = createDataResponseSchema(
  z.array(RoleMenuOptionSchema),
);
export const MenuDetailResponseSchema = createDataResponseSchema(MenuItemSchema);
export const CreateMenuResponseSchema = createDataResponseSchema(IdDataSchema);
export const AsyncRoutesResponseSchema = createDataResponseSchema(
  AsyncRoutesDataSchema,
);
