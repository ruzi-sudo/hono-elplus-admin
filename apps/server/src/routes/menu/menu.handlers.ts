import { OpenAPIHono } from "@hono/zod-openapi";
import { validatorParamsHook } from "../../common/validator";
import { getAuthenticatedUser } from "../../middlewares/auth";
import * as menuService from "../../service/menu.service";
import * as routes from "./menu.routes";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.listMenus, async (c) => {
  const data = await menuService.listAllMenus();
  return c.json({ data }, 200);
});

// Register static sub-path before /menus/{id}
route.openapi(routes.listMenuOptions, async (c) => {
  const data = await menuService.getRoleMenuTree();
  return c.json({ data }, 200);
});

route.openapi(routes.getMenu, async (c) => {
  const { id } = c.req.valid("param");
  const data = await menuService.getMenuById(id);
  return c.json({ data }, 200);
});

route.openapi(routes.createMenu, async (c) => {
  const body = c.req.valid("json");
  const data = await menuService.createMenu(body, getAuthenticatedUser(c));
  c.header("Location", `/api/v1/menus/${data.id}`);
  return c.json({ data }, 201);
});

route.openapi(routes.updateMenu, async (c) => {
  const { id } = c.req.valid("param");
  const body = c.req.valid("json");
  const data = await menuService.updateMenu(
    { id, ...body },
    getAuthenticatedUser(c),
  );
  return c.json({ data }, 200);
});

route.openapi(routes.deleteMenu, async (c) => {
  const { id } = c.req.valid("param");
  await menuService.deleteMenu(id, getAuthenticatedUser(c));
  return c.body(null, 204);
});

route.openapi(routes.listAsyncRoutes, async (c) => {
  const user = getAuthenticatedUser(c);
  const data = await menuService.getAsyncRoutesWithForbidden(user.roles);
  return c.json({ data }, 200);
});
