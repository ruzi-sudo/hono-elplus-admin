import { OpenAPIHono } from "@hono/zod-openapi";
import { validatorParamsHook } from "../../common/validator";
import { getAuthenticatedUser } from "../../middlewares/auth";
import {
  assertButtonPermission,
  assertSystemAdmin,
} from "../../middlewares/rbac";
import * as roleService from "../../service/role.service";
import * as routes from "./role.routes";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.listRoles, async (c) => {
  const query = c.req.valid("query");
  const user = getAuthenticatedUser(c);
  const { items, pagination } = await roleService.listRoles(
    {
      name: query.name,
      status: query.status,
      code: query.code,
      sort: query.sort,
      page: query.page,
      limit: query.limit,
    },
    user,
  );
  return c.json({ data: items, pagination }, 200);
});

// Register static sub-path before /roles/{id}
route.openapi(routes.listRoleOptions, async (c) => {
  const data = await roleService.listAllRoles(getAuthenticatedUser(c));
  return c.json({ data }, 200);
});

route.openapi(routes.getRole, async (c) => {
  const { id } = c.req.valid("param");
  const user = getAuthenticatedUser(c);
  const data = await roleService.getRoleById(id, user);
  return c.json({ data }, 200);
});

route.openapi(routes.createRole, async (c) => {
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-role:add");
  const body = c.req.valid("json");
  const data = await roleService.createRole(body);
  c.header("Location", `/api/v1/roles/${data.id}`);
  return c.json({ data }, 201);
});

route.openapi(routes.updateRole, async (c) => {
  const { id } = c.req.valid("param");
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-role:edit");
  const data = await roleService.updateRole({ id, ...body }, user);
  return c.json({ data }, 200);
});

route.openapi(routes.deleteRole, async (c) => {
  const { id } = c.req.valid("param");
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-role:delete");
  await roleService.deleteRole(id, user);
  return c.body(null, 204);
});

route.openapi(routes.getRoleMenus, async (c) => {
  const { id } = c.req.valid("param");
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-role:configure-permission");
  const data = await roleService.getRoleMenuIds(id, user);
  return c.json({ data }, 200);
});

route.openapi(routes.saveRoleMenus, async (c) => {
  const { id } = c.req.valid("param");
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-role:save-permission");
  await roleService.saveRoleMenu(id, body.menuIds, body.homePageId, user);
  return c.body(null, 204);
});

route.openapi(routes.getRoleApiPermissions, async (c) => {
  const { id } = c.req.valid("param");
  const user = getAuthenticatedUser(c);
  const data = await roleService.getRoleApiPermissionIds(id, user);
  return c.json({ data }, 200);
});

route.openapi(routes.saveRoleApiPermissions, async (c) => {
  const { id } = c.req.valid("param");
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-api-permission:save");
  await roleService.saveRoleApiPermissions(id, body.apiPermissionIds, user);
  return c.body(null, 204);
});

route.openapi(routes.listApiPermissions, async (c) => {
  const data = await roleService.listApiPermissions(getAuthenticatedUser(c));
  return c.json({ data }, 200);
});

// Register static sub-path before /api-permissions/{id}
route.openapi(routes.listApiPermissionRoles, async (c) => {
  const data = await roleService.listApiPermissionRoles(getAuthenticatedUser(c));
  return c.json({ data }, 200);
});

route.openapi(routes.getApiPermission, async (c) => {
  const { id } = c.req.valid("param");
  const data = await roleService.getApiPermissionById(id);
  return c.json({ data }, 200);
});

route.openapi(routes.createApiPermission, async (c) => {
  const user = getAuthenticatedUser(c);
  assertSystemAdmin(user);
  await assertButtonPermission(user, "system-api-permission:add");
  const body = c.req.valid("json");
  const data = await roleService.createApiPermission(body);
  c.header("Location", `/api/v1/api-permissions/${data.id}`);
  return c.json({ data }, 201);
});

route.openapi(routes.updateApiPermission, async (c) => {
  assertSystemAdmin(getAuthenticatedUser(c));
  const { id } = c.req.valid("param");
  const body = c.req.valid("json");
  const data = await roleService.updateApiPermission({ id, ...body });
  return c.json({ data }, 200);
});
