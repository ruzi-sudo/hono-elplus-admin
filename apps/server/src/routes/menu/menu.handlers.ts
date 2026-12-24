import { OpenAPIHono } from "@hono/zod-openapi";
import { validatorParamsHook } from "../../common/validator";
import { getAuthenticatedUser } from "../../middlewares/auth";
import {
  assertButtonPermission,
  assertSystemAdmin,
} from "../../middlewares/rbac";
import * as authService from "../../service/auth.service";
import * as menuService from "../../service/menu.service";
import * as routes from "./menu.routes";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.listMenus, async (c) => {
  const data = await menuService.listAllMenus();
  return c.json({ data }, 200);
});

// Register static sub-paths before /menus/{id}
route.openapi(routes.listMenuOptions, async (c) => {
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-role:configure-permission");
  const data = await menuService.getRoleMenuTree(user);
  return c.json({ data }, 200);
});

route.openapi(routes.reorderMenus, async (c) => {
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  assertSystemAdmin(user);
  await assertButtonPermission(user, "system-menu:edit");
  await menuService.reorderMenus(body.parentId, body.orderedIds, user);
  return c.body(null, 204);
});

route.openapi(routes.getMenu, async (c) => {
  const { id } = c.req.valid("param");
  const data = await menuService.getMenuById(id);
  return c.json({ data }, 200);
});

route.openapi(routes.createMenu, async (c) => {
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  assertSystemAdmin(user);
  await assertButtonPermission(
    user,
    (Number(body.parentId) || 0) > 0
      ? "system-menu:add-child"
      : "system-menu:add",
  );
  const data = await menuService.createMenu(body, user);
  c.header("Location", `/api/v1/menus/${data.id}`);
  return c.json({ data }, 201);
});

route.openapi(routes.updateMenu, async (c) => {
  const { id } = c.req.valid("param");
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  assertSystemAdmin(user);
  await assertButtonPermission(user, "system-menu:edit");
  const data = await menuService.updateMenu({ id, ...body }, user);
  return c.json({ data }, 200);
});

route.openapi(routes.deleteMenu, async (c) => {
  const { id } = c.req.valid("param");
  const user = getAuthenticatedUser(c);
  assertSystemAdmin(user);
  await assertButtonPermission(user, "system-menu:delete");
  await menuService.deleteMenu(id, user);
  return c.body(null, 204);
});

route.openapi(routes.listAsyncRoutes, async (c) => {
  const user = getAuthenticatedUser(c);
  const [routeData, authProfile] = await Promise.all([
    menuService.getAsyncRoutesWithForbidden(user.roleCode),
    authService.loadUserAuthorizationProfile(user.userId),
  ]);
  return c.json(
    {
      data: {
        ...routeData,
        role: authProfile.role,
        permissions: authProfile.permissions,
        apiPermissions: authProfile.apiPermissions,
        homePath: authProfile.homePath,
      },
    },
    200,
  );
});
