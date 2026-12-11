import { z } from "zod";

/** Menu fields; menu-type conditional requirements remain in the existing UI and service. */
export const MenuFieldsSchema = z.object({
  parentId: z.coerce.number().optional(),
  menuType: z.coerce.number(),
  title: z.string().min(1),
  name: z.string().optional(),
  path: z.string().optional(),
  component: z.string().optional(),
  rank: z.coerce.number().optional(),
  redirect: z.string().optional(),
  icon: z.string().optional(),
  extraIcon: z.string().optional(),
  enterTransition: z.string().optional(),
  leaveTransition: z.string().optional(),
  activePath: z.string().optional(),
  auths: z.string().optional(),
  keepAlive: z.coerce.number().optional(),
  hiddenTag: z.coerce.number().optional(),
  fixedTag: z.coerce.number().optional(),
  showLink: z.coerce.number().optional(),
  showParent: z.coerce.number().optional(),
  status: z.coerce.number().optional()
});
/** Menu creation uses the existing page-type default. */
export const CreateMenuSchema = MenuFieldsSchema.extend({ menuType: z.coerce.number().default(0) });
/** Menu update request. */
export const UpdateMenuSchema = MenuFieldsSchema.partial().extend({ id: z.coerce.number() });
