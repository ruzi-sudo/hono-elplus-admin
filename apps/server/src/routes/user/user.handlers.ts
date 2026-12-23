import { OpenAPIHono } from "@hono/zod-openapi";
import { validatorParamsHook } from "../../common/validator";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { assertButtonPermission } from "../../middlewares/rbac";
import * as authService from "../../service/auth.service";
import * as roleService from "../../service/role.service";
import * as userService from "../../service/user.service";
import * as routes from "./user.routes";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.listUsers, async (c) => {
  const query = c.req.valid("query");
  const { items, pagination } = await userService.listUsers({
    q: query.q,
    username: query.username,
    email: query.email,
    status: query.status,
    sort: query.sort,
    page: query.page,
    limit: query.limit,
  });
  return c.json({ data: items, pagination }, 200);
});

route.openapi(routes.getUser, async (c) => {
  const { id } = c.req.valid("param");
  const data = await userService.getUserById(id);
  return c.json({ data }, 200);
});

route.openapi(routes.createUser, async (c) => {
  const body = c.req.valid("json");
  if (body.roleIds !== undefined) {
    const user = getAuthenticatedUser(c);
    await assertButtonPermission(user, "system-user:assign-role");
    await roleService.assertRolesAssignable(user, body.roleIds);
  }
  const data = await userService.createUser(body);
  c.header("Location", `/api/v1/users/${data.id}`);
  return c.json({ data }, 201);
});

route.openapi(routes.updateUser, async (c) => {
  const { id } = c.req.valid("param");
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  let nextRoleIds = body.roleIds;
  if (body.roleIds !== undefined) {
    const existingRoleIds = await roleService.getRoleIdsByUserId(id);
    const existingSet = new Set(existingRoleIds);
    const requestedUnique = [...new Set(body.roleIds)];
    const rolesChanged =
      requestedUnique.length !== existingSet.size ||
      requestedUnique.some((roleId) => !existingSet.has(roleId));
    if (rolesChanged) {
      await assertButtonPermission(user, "system-user:assign-role");
      await roleService.assertRolesAssignable(
        user,
        requestedUnique,
        existingRoleIds,
      );
      nextRoleIds = requestedUnique;
    } else {
      nextRoleIds = undefined;
    }
  }
  const data = await userService.updateUser(
    { id, ...body, roleIds: nextRoleIds },
    user,
  );
  return c.json({ data }, 200);
});

route.openapi(routes.deleteUser, async (c) => {
  const { id } = c.req.valid("param");
  await userService.deleteUser(id, getAuthenticatedUser(c));
  return c.body(null, 204);
});

route.openapi(routes.batchDeleteUsers, async (c) => {
  const body = c.req.valid("json");
  await userService.batchDeleteUser(body.ids, getAuthenticatedUser(c));
  return c.body(null, 204);
});

route.openapi(routes.resetUserPassword, async (c) => {
  const { id } = c.req.valid("param");
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  await userService.assertCanManageUser(user, id, "reset-password");
  await authService.resetUserPassword(id, body.password);
  return c.body(null, 204);
});

route.openapi(routes.listUserRoleIds, async (c) => {
  const { id } = c.req.valid("param");
  await userService.getUserById(id);
  const data = await roleService.getRoleIdsByUserId(id);
  return c.json({ data }, 200);
});
