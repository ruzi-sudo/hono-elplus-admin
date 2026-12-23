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
  const user = getAuthenticatedUser(c);
  const { items, pagination } = await userService.listUsers(
    {
      q: query.q,
      username: query.username,
      email: query.email,
      status: query.status,
      sort: query.sort,
      page: query.page,
      limit: query.limit,
    },
    user,
  );
  return c.json({ data: items, pagination }, 200);
});

route.openapi(routes.getUser, async (c) => {
  const { id } = c.req.valid("param");
  const user = getAuthenticatedUser(c);
  const data = await userService.getUserById(id, user);
  return c.json({ data }, 200);
});

route.openapi(routes.createUser, async (c) => {
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-user:add");
  if (body.roleIds !== undefined) {
    await assertButtonPermission(user, "system-user:assign-role");
  }
  const data = await userService.createUser(body, user);
  c.header("Location", `/api/v1/users/${data.id}`);
  return c.json({ data }, 201);
});

route.openapi(routes.updateUser, async (c) => {
  const { id } = c.req.valid("param");
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  const hasProfileFieldChanges =
    body.username !== undefined ||
    body.email !== undefined ||
    body.status !== undefined ||
    body.singleSession !== undefined ||
    body.remark !== undefined;

  if (hasProfileFieldChanges || body.roleIds === undefined) {
    await assertButtonPermission(user, "system-user:edit");
  }
  if (body.roleIds !== undefined) {
    await assertButtonPermission(user, "system-user:assign-role");
  }

  const data = await userService.updateUser({ id, ...body }, user);
  return c.json({ data }, 200);
});

route.openapi(routes.deleteUser, async (c) => {
  const { id } = c.req.valid("param");
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-user:delete");
  await userService.deleteUser(id, user);
  return c.body(null, 204);
});

route.openapi(routes.batchDeleteUsers, async (c) => {
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-user:batch-delete");
  await userService.batchDeleteUser(body.ids, user);
  return c.body(null, 204);
});

route.openapi(routes.resetUserPassword, async (c) => {
  const { id } = c.req.valid("param");
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-user:reset-password");
  await userService.assertCanManageUser(user, id, "reset-password");
  await authService.resetUserPassword(id, body.password);
  return c.body(null, 204);
});

route.openapi(routes.listUserRoleIds, async (c) => {
  const { id } = c.req.valid("param");
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-user:assign-role");
  await userService.getUserById(id, user);
  const data = await roleService.getRoleIdsByUserId(id);
  return c.json({ data }, 200);
});
