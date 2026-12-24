import { OpenAPIHono } from "@hono/zod-openapi";
import { validatorParamsHook } from "../../common/validator";
import { getAuthenticatedUser } from "../../middlewares/auth";
import {
  assertButtonPermission,
  assertSystemAdmin,
} from "../../middlewares/rbac";
import * as monitorService from "../../service/monitor.service";
import * as routes from "./monitor.routes";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.listOnlineUsers, async (c) => {
  const query = c.req.valid("query");
  const user = getAuthenticatedUser(c);
  const { items, pagination } = await monitorService.listOnlineUsers(
    {
      username: query.username,
      sort: query.sort,
      page: query.page,
      limit: query.limit,
    },
    user,
  );
  return c.json({ data: items, pagination }, 200);
});

route.openapi(routes.forceOffline, async (c) => {
  const { id } = c.req.valid("param");
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "online-user:force-logout");
  await monitorService.forceOffline(id, user);
  return c.body(null, 204);
});

route.openapi(routes.listLoginLogs, async (c) => {
  const query = c.req.valid("query");
  const { items, pagination } = await monitorService.listLoginLogs({
    username: query.username,
    status: query.status,
    startTime: query.startTime,
    endTime: query.endTime,
    sort: query.sort,
    page: query.page,
    limit: query.limit,
  });
  return c.json({ data: items, pagination }, 200);
});

route.openapi(routes.batchDeleteLoginLogs, async (c) => {
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  assertSystemAdmin(user);
  await assertButtonPermission(user, "login-log:batch-delete");
  await monitorService.deleteLoginLogs(body.ids, user);
  return c.body(null, 204);
});

route.openapi(routes.clearLoginLogs, async (c) => {
  const user = getAuthenticatedUser(c);
  assertSystemAdmin(user);
  await assertButtonPermission(user, "login-log:clear");
  await monitorService.clearLoginLogs(user);
  return c.body(null, 204);
});

route.openapi(routes.listSystemLogs, async (c) => {
  const query = c.req.valid("query");
  const { items, pagination } = await monitorService.listSystemLogs({
    module: query.module,
    startTime: query.startTime,
    endTime: query.endTime,
    sort: query.sort,
    page: query.page,
    limit: query.limit,
  });
  return c.json({ data: items, pagination }, 200);
});

route.openapi(routes.batchDeleteSystemLogs, async (c) => {
  const body = c.req.valid("json");
  const user = getAuthenticatedUser(c);
  assertSystemAdmin(user);
  await assertButtonPermission(user, "system-log:batch-delete");
  await monitorService.deleteSystemLogs(body.ids, user);
  return c.body(null, 204);
});

route.openapi(routes.clearSystemLogs, async (c) => {
  const user = getAuthenticatedUser(c);
  assertSystemAdmin(user);
  await assertButtonPermission(user, "system-log:clear");
  await monitorService.clearSystemLogs(user);
  return c.body(null, 204);
});

route.openapi(routes.getSystemLogDetail, async (c) => {
  const { id } = c.req.valid("param");
  const user = getAuthenticatedUser(c);
  await assertButtonPermission(user, "system-log:view");
  const data = await monitorService.getSystemLogDetail(id, user);
  return c.json({ data }, 200);
});
