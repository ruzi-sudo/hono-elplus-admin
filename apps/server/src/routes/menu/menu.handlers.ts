import { OpenAPIHono } from "@hono/zod-openapi";
import { success } from "../../common/response";
import { validatorParamsHook } from "../../common/validator";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { isSystemAdmin } from "../../middlewares/rbac";
import { BIZ_CODE } from "@hono-elplus-admin/shared";
import { ForbiddenException } from "../../common/exception";
import { eq } from "drizzle-orm";
import { getDb } from "@hono-elplus-admin/db";
import { sysPages } from "@hono-elplus-admin/db/schema";
import * as routes from "./menu.routes";
import * as menuService from "../../service/menu.service";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c)
});

route.openapi(routes.listMenus, async c => {
  const data = await menuService.listAllMenus();
  return c.json(success(c, data));
});

route.openapi(routes.createMenu, async c => {
  const body = c.req.valid("json");
  if (!isSystemAdmin(getAuthenticatedUser(c)) && (body.menuType !== 0 || body.auths)) {
    throw new ForbiddenException(BIZ_CODE.PERMISSION_BUTTON_ADMIN_ONLY);
  }
  const data = await menuService.createMenu(body);
  return c.json(success(c, data));
});

route.openapi(routes.updateMenu, async c => {
  const body = c.req.valid("json");
  {
    if (!isSystemAdmin(getAuthenticatedUser(c))) {
      const db = await getDb();
      const [existing] = await db
        .select({ menuType: sysPages.menuType, auths: sysPages.auths })
        .from(sysPages)
        .where(eq(sysPages.id, body.id))
        .limit(1);
      if (
        existing?.menuType === 1 ||
        existing?.auths ||
        (body.menuType !== undefined && body.menuType !== 0) ||
        body.auths
      ) {
        throw new ForbiddenException(BIZ_CODE.PERMISSION_BUTTON_EDIT_ADMIN_ONLY);
      }
    }
    await menuService.updateMenu(body);
    return c.json(success(c, {}));
  }
});

route.openapi(routes.deleteMenu, async c => {
  const body = c.req.valid("json");
  {
    if (!isSystemAdmin(getAuthenticatedUser(c))) {
      const menus = await menuService.listAllMenus();
      const byId = new Map(menus.map(menu => [menu.id, menu]));
      for (const menu of menus) {
        if (menu.menuType !== 1 && !menu.auths) continue;
        const seen = new Set<number>();
        let current: typeof menu | undefined = menu;
        while (current && !seen.has(current.id)) {
          if (current.id === body.id) {
            throw new ForbiddenException(BIZ_CODE.PERMISSION_BUTTON_DELETE_ADMIN_ONLY);
          }
          seen.add(current.id);
          current = byId.get(current.parentId);
        }
      }
    }
    await menuService.deleteMenu(body.id);
    return c.json(success(c, {}));
  }
});

route.openapi(routes.getAsyncRoutes, async c => {
  const user = (c as any).get("user") as { roles: string[] };
  const data = await menuService.getAsyncRoutes(user.roles);
  return c.json(success(c, data));
});
