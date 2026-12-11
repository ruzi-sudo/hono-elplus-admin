import { OpenAPIHono } from "@hono/zod-openapi";
import { success } from "../../common/response";
import { validatorParamsHook } from "../../common/validator";
import * as routes from "./role.routes";
import * as roleService from "../../service/role.service";
import * as menuService from "../../service/menu.service";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { assertButtonPermission, assertSystemAdmin } from "../../middlewares/rbac";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c)
});

route.openapi(routes.listRoles, async c => {
  const body = c.req.valid("json");
  const data = await roleService.listRoles({
    name: body.name,
    status: body.status,
    code: body.code,
    sortBy: body.sortBy,
    sortOrder: body.sortOrder,
    pageNum: body.pageNum,
    pageSize: body.pageSize
  });
  return c.json(success(c, data));
});

route.openapi(routes.createRole, async c => {
  const body = c.req.valid("json") as {
    name: string;
    code: string;
    status?: number;
    remark?: string;
  };
  {
    const data = await roleService.createRole(body);
    return c.json(success(c, data));
  }
});

route.openapi(routes.updateRole, async c => {
  const body = c.req.valid("json") as {
    id: number;
    name?: string;
    code?: string;
    status?: number;
    remark?: string;
  };
  {
    await roleService.updateRole(body, getAuthenticatedUser(c));
    return c.json(success(c, {}));
  }
});

route.openapi(routes.deleteRole, async c => {
  const body = c.req.valid("json");
  {
    await roleService.deleteRole(body.id);
    return c.json(success(c, {}));
  }
});

route.openapi(routes.saveRoleMenu, async c => {
  const body = c.req.valid("json");
  {
    await roleService.saveRoleMenu(body.id, body.menuIds, body.homePageId, getAuthenticatedUser(c));
    return c.json(success(c, {}));
  }
});

route.openapi(routes.listApiPermissions, async c => {
  const data = await roleService.listApiPermissions(getAuthenticatedUser(c));
  return c.json(success(c, data));
});

route.openapi(routes.listApiPermissionRoles, async c => {
  const data = await roleService.listApiPermissionRoles();
  return c.json(success(c, data), 200);
});

route.openapi(routes.getRoleApiPermissionIds, async c => {
  const body = c.req.valid("json");
  const data = await roleService.getRoleApiPermissionIds(body.id);
  return c.json(success(c, data));
});

route.openapi(routes.createApiPermission, async c => {
  const user = getAuthenticatedUser(c);
  assertSystemAdmin(user);
  await assertButtonPermission(user, "system-api-permission:add");
  const body = c.req.valid("json") as Parameters<typeof roleService.createApiPermission>[0];
  {
    const data = await roleService.createApiPermission(body);
    return c.json(success(c, data));
  }
});

route.openapi(routes.updateApiPermission, async c => {
  assertSystemAdmin(getAuthenticatedUser(c));
  const body = c.req.valid("json") as Parameters<typeof roleService.updateApiPermission>[0];
  {
    await roleService.updateApiPermission(body);
    return c.json(success(c, {}));
  }
});

route.openapi(routes.saveRoleApiPermissions, async c => {
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  {
    await assertButtonPermission(user, "system-api-permission:save");
    await roleService.saveRoleApiPermissions(body.id, body.apiPermissionIds, user);
    return c.json(success(c, {}));
  }
});

route.openapi(routes.roleMenu, async c => {
  const data = await menuService.getRoleMenuTree();
  return c.json(success(c, data));
});

route.openapi(routes.roleMenuIds, async c => {
  const body = c.req.valid("json");
  const data = await roleService.getRoleMenuIds(body.id);
  return c.json(success(c, data));
});
