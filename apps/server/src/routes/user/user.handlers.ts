import { OpenAPIHono } from "@hono/zod-openapi";
import { success } from "../../common/response";
import { validatorParamsHook } from "../../common/validator";
import * as routes from "./user.routes";
import * as userService from "../../service/user.service";
import * as roleService from "../../service/role.service";
import * as authService from "../../service/auth.service";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { assertButtonPermission } from "../../middlewares/rbac";
import { assertSystemAdmin } from "../../middlewares/rbac";
import { ParamsException } from "../../common/exception";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c)
});

route.openapi(routes.listUsers, async c => {
  const body = c.req.valid("json");
  const data = await userService.listUsers({
    username: body.username,
    status: body.status,
    email: body.email,
    sortBy: body.sortBy,
    sortOrder: body.sortOrder,
    pageNum: body.pageNum,
    pageSize: body.pageSize
  });
  return c.json(success(c, data));
});

route.openapi(routes.createUser, async c => {
  const body = c.req.valid("json") as {
    username: string;
    password: string;
    email?: string;
    status?: number;
    roleIds?: number[];
    remark?: string;
  };
  {
    if (body.roleIds !== undefined) {
      const user = getAuthenticatedUser(c);
      await assertButtonPermission(user, "system-user:assign-role");
      await roleService.assertRolesAssignable(user, body.roleIds);
    }
    const data = await userService.createUser(body);
    return c.json(success(c, data));
  }
});

route.openapi(routes.updateUser, async c => {
  const body = c.req.valid("json") as {
    id: number;
    username?: string;
    email?: string;
    status?: number;
    roleIds?: number[];
    remark?: string;
  };
  {
    const actor = getAuthenticatedUser(c);
    if (body.id !== actor.userId) assertSystemAdmin(actor);
    else await userService.assertNotSystemAdminTarget(body.id);
    if (body.roleIds !== undefined) {
      const user = getAuthenticatedUser(c);
      await assertButtonPermission(user, "system-user:assign-role");
      await roleService.assertRolesAssignable(user, body.roleIds);
    }
    await userService.updateUser(body);
    return c.json(success(c, {}));
  }
});

route.openapi(routes.deleteUser, async c => {
  const body = c.req.valid("json");
  {
    const actor = getAuthenticatedUser(c);
    if (!actor.roles.includes("admin")) await userService.assertNotSystemAdminTarget(body.id);
    await userService.deleteUser(body.id);
    return c.json(success(c, {}));
  }
});

route.openapi(routes.batchDeleteUser, async c => {
  const body = c.req.valid("json");
  const actor = getAuthenticatedUser(c);
  if (!actor.roles.includes("admin")) {
    for (const id of body.ids) await userService.assertNotSystemAdminTarget(id);
  }
  await userService.batchDeleteUser(body.ids);
  return c.json(success(c, {}));
});

route.openapi(routes.resetPassword, async c => {
  const body = c.req.valid("json");
  {
    const actor = getAuthenticatedUser(c);
    if (!actor.roles.includes("admin")) await userService.assertNotSystemAdminTarget(body.id);
    await authService.resetUserPassword(body.id, body.password);
    return c.json(success(c, {}));
  }
});

route.openapi(routes.listAllRoles, async c => {
  const data = await roleService.listAllRoles();
  return c.json(success(c, data));
});

route.openapi(routes.listRoleIds, async c => {
  const body = c.req.valid("json");
  if (!body.userId) {
    throw new ParamsException();
  }
  const data = await roleService.getRoleIdsByUserId(body.userId);
  return c.json(success(c, data));
});
