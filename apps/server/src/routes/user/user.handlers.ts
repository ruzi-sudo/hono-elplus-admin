import { OpenAPIHono } from "@hono/zod-openapi";
import { validatorParamsHook } from "../../common/validator";
import * as routes from "./user.routes";
import * as userService from "../../service/user.service";
import * as roleService from "../../service/role.service";
import * as authService from "../../service/auth.service";
import { getAuthenticatedUser } from "../../middlewares/auth";
import { assertButtonPermission } from "../../middlewares/rbac";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.listUsers, async (c) => {
  const body = c.req.valid("json");
  const data = await userService.listUsers({
    username: body.username,
    status: body.status,
    email: body.email,
    sortBy: body.sortBy,
    sortOrder: body.sortOrder,
    pageNum: body.pageNum,
    pageSize: body.pageSize,
  });
  return c.json({ code: 0, message: "操作成功", data });
});

route.openapi(routes.createUser, async (c) => {
  const body = c.req.valid("json") as {
    username: string;
    password: string;
    email?: string;
    status?: number;
    roleIds?: number[];
    remark?: string;
  };
  try {
    if (body.roleIds !== undefined) {
      const user = getAuthenticatedUser(c);
      await assertButtonPermission(user, "system-user:assign-role");
      await roleService.assertRolesAssignable(user, body.roleIds);
    }
    const data = await userService.createUser(body);
    return c.json({ code: 0, message: "操作成功", data });
  } catch (err: any) {
    return c.json(
      { code: err.code || 10001, message: err.message || "创建失败", data: {} },
      err.status || 400,
    );
  }
});

route.openapi(routes.updateUser, async (c) => {
  const body = c.req.valid("json") as {
    id: number;
    username?: string;
    email?: string;
    status?: number;
    roleIds?: number[];
    remark?: string;
  };
  try {
    const user = getAuthenticatedUser(c);
    if (body.roleIds !== undefined) {
      await assertButtonPermission(user, "system-user:assign-role");
      await roleService.assertRolesAssignable(user, body.roleIds);
    }
    await userService.updateUser(body, user);
    return c.json({ code: 0, message: "操作成功", data: {} });
  } catch (err: any) {
    return c.json(
      { code: err.code || 10001, message: err.message || "修改失败", data: {} },
      err.status || 400,
    );
  }
});

route.openapi(routes.deleteUser, async (c) => {
  const body = c.req.valid("json");
  try {
    await userService.deleteUser(body.id, getAuthenticatedUser(c));
    return c.json({ code: 0, message: "操作成功", data: {} });
  } catch (err: any) {
    return c.json(
      { code: err.code || 10001, message: err.message || "删除失败", data: {} },
      err.status || 400,
    );
  }
});

route.openapi(routes.batchDeleteUser, async (c) => {
  const body = c.req.valid("json");
  try {
    await userService.batchDeleteUser(body.ids, getAuthenticatedUser(c));
    return c.json({ code: 0, message: "操作成功", data: {} });
  } catch (err: any) {
    return c.json(
      {
        code: err.code || 10001,
        message: err.message || "批量删除失败",
        data: {},
      },
      err.status || 400,
    );
  }
});

route.openapi(routes.resetPassword, async (c) => {
  const body = c.req.valid("json");
  try {
    const user = getAuthenticatedUser(c);
    await userService.assertCanManageUser(user, body.id, "reset-password");
    await authService.resetUserPassword(body.id, body.password);
    return c.json({ code: 0, message: "操作成功", data: {} });
  } catch (err: any) {
    return c.json(
      { code: err.code || 10001, message: err.message || "重置失败", data: {} },
      err.status || 400,
    );
  }
});

route.openapi(routes.listAllRoles, async (c) => {
  const data = await roleService.listAllRoles();
  return c.json({ code: 0, message: "操作成功", data });
});

route.openapi(routes.listRoleIds, async (c) => {
  const body = c.req.valid("json");
  if (!body.userId) {
    return c.json(
      { code: 10001, message: "请求参数缺失或格式不正确", data: [] },
      400,
    );
  }
  const data = await roleService.getRoleIdsByUserId(body.userId);
  return c.json({ code: 0, message: "操作成功", data });
});
