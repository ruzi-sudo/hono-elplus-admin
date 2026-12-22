import { OpenAPIHono } from "@hono/zod-openapi";
import { validatorParamsHook } from "../../common/validator";
import * as routes from "./role.routes";
import * as roleService from "../../service/role.service";
import * as menuService from "../../service/menu.service";
import { ApiException } from "../../common/exception";
import { getAuthenticatedUser } from "../../middlewares/auth";
import {
  assertButtonPermission,
  assertSystemAdmin,
} from "../../middlewares/rbac";

function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const candidate = err as { code?: unknown; errno?: unknown; cause?: unknown };
  if (candidate.code === "ER_DUP_ENTRY" || candidate.errno === 1062) return true;
  if (candidate.cause) return isDuplicateKeyError(candidate.cause);
  return false;
}

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.listRoles, async (c) => {
  const body = c.req.valid("json");
  const data = await roleService.listRoles({
    name: body.name,
    status: body.status,
    code: body.code,
    sortBy: body.sortBy,
    sortOrder: body.sortOrder,
    pageNum: body.pageNum,
    pageSize: body.pageSize,
  });
  return c.json({ code: 0, message: "操作成功", data });
});

route.openapi(routes.createRole, async (c) => {
  const body = c.req.valid("json") as {
    name: string;
    code: string;
    status?: number;
    remark?: string;
  };
  try {
    const data = await roleService.createRole(body);
    return c.json({ code: 0, message: "操作成功", data });
  } catch (err: any) {
    return c.json(
      { code: err.code || 10001, message: err.message || "创建失败", data: {} },
      err.status || 400,
    );
  }
});

route.openapi(routes.updateRole, async (c) => {
  const body = c.req.valid("json") as {
    id: number;
    name?: string;
    code?: string;
    status?: number;
    remark?: string;
  };
  try {
    await roleService.updateRole(body, getAuthenticatedUser(c));
    return c.json({ code: 0, message: "操作成功", data: {} });
  } catch (err: any) {
    return c.json(
      { code: err.code || 10001, message: err.message || "修改失败", data: {} },
      err.status || 400,
    );
  }
});

route.openapi(routes.deleteRole, async (c) => {
  const body = c.req.valid("json");
  try {
    await roleService.deleteRole(body.id, getAuthenticatedUser(c));
    return c.json({ code: 0, message: "操作成功", data: {} });
  } catch (err: any) {
    return c.json(
      { code: err.code || 10001, message: err.message || "删除失败", data: {} },
      err.status || 400,
    );
  }
});

route.openapi(routes.saveRoleMenu, async (c) => {
  const body = c.req.valid("json");
  try {
    await roleService.saveRoleMenu(
      body.id,
      body.menuIds,
      body.homePageId,
      getAuthenticatedUser(c),
    );
    return c.json({ code: 0, message: "操作成功", data: {} });
  } catch (err: any) {
    return c.json(
      { code: err.code || 10001, message: err.message || "保存失败", data: {} },
      err.status || 400,
    );
  }
});

route.openapi(routes.listApiPermissions, async (c) => {
  const data = await roleService.listApiPermissions(getAuthenticatedUser(c));
  return c.json({ code: 0, message: "操作成功", data });
});

route.openapi(routes.listApiPermissionRoles, async (c) => {
  const data = await roleService.listApiPermissionRoles();
  return c.json({ code: 0, message: "操作成功", data }, 200);
});

route.openapi(routes.getRoleApiPermissionIds, async (c) => {
  const body = c.req.valid("json");
  try {
    const data = await roleService.getRoleApiPermissionIds(body.id);
    return c.json({ code: 0, message: "操作成功", data });
  } catch (err: any) {
    return c.json(
      { code: err.code || 10001, message: err.message || "查询失败", data: {} },
      err.status || 400,
    );
  }
});

route.openapi(routes.createApiPermission, async (c) => {
  const user = getAuthenticatedUser(c);
  assertSystemAdmin(user);
  await assertButtonPermission(user, "system-api-permission:add");
  const body = c.req.valid("json") as Parameters<typeof roleService.createApiPermission>[0];
  try {
    const data = await roleService.createApiPermission(body);
    return c.json({ code: 0, message: "操作成功", data });
  } catch (err: unknown) {
    if (err instanceof ApiException) {
      return c.json({ code: err.code, message: err.message, data: {} }, err.status);
    }
    if (isDuplicateKeyError(err)) {
      return c.json(
        { code: 10001, message: "接口编码或请求方法与路径已存在", data: {} },
        400,
      );
    }
    return c.json({ code: 10001, message: "创建失败", data: {} }, 400);
  }
});

route.openapi(routes.updateApiPermission, async (c) => {
  assertSystemAdmin(getAuthenticatedUser(c));
  const body = c.req.valid("json") as Parameters<typeof roleService.updateApiPermission>[0];
  try {
    await roleService.updateApiPermission(body);
    return c.json({ code: 0, message: "操作成功", data: {} });
  } catch (err: unknown) {
    if (err instanceof ApiException) {
      return c.json({ code: err.code, message: err.message, data: {} }, err.status);
    }
    if (isDuplicateKeyError(err)) {
      return c.json(
        { code: 10001, message: "接口编码或请求方法与路径已存在", data: {} },
        400,
      );
    }
    return c.json({ code: 10001, message: "更新失败", data: {} }, 400);
  }
});

route.openapi(routes.saveRoleApiPermissions, async (c) => {
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  try {
    await assertButtonPermission(user, "system-api-permission:save");
    await roleService.saveRoleApiPermissions(
      body.id,
      body.apiPermissionIds,
      user,
    );
    return c.json({ code: 0, message: "操作成功", data: {} });
  } catch (err: any) {
    return c.json(
      { code: err.code || 10001, message: err.message || "保存失败", data: {} },
      err.status || 400,
    );
  }
});

route.openapi(routes.roleMenu, async (c) => {
  const data = await menuService.getRoleMenuTree();
  return c.json({ code: 0, message: "操作成功", data });
});

route.openapi(routes.roleMenuIds, async (c) => {
  const body = c.req.valid("json");
  try {
    const data = await roleService.getRoleMenuIds(body.id);
    return c.json({ code: 0, message: "操作成功", data });
  } catch (err: any) {
    return c.json(
      { code: err.code || 10001, message: err.message || "查询失败", data: {} },
      err.status || 400,
    );
  }
});
