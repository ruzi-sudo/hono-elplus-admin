import { z } from "@hono/zod-openapi";

/** Flat menu catalog; clients derive their own tree for display. */
export const MenuItemSchema = z.object({
  parentId: z.number(),
  id: z.number(),
  menuType: z.number(),
  title: z.string(),
  name: z.string(),
  path: z.string(),
  component: z.string(),
  rank: z.number().nullable(),
  redirect: z.string(),
  icon: z.string(),
  extraIcon: z.string(),
  enterTransition: z.string(),
  leaveTransition: z.string(),
  activePath: z.string(),
  auths: z.string(),
  keepAlive: z.boolean(),
  hiddenTag: z.boolean(),
  fixedTag: z.boolean(),
  showLink: z.boolean(),
  showParent: z.boolean(),
  status: z.number()
});

/** Minimal role menu grant projection. */
export const RoleMenuItemSchema = MenuItemSchema.pick({
  parentId: true,
  id: true,
  menuType: true,
  title: true,
  path: true,
  component: true,
  showLink: true,
  status: true
});
