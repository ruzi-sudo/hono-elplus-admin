import { OpenAPIHono } from "@hono/zod-openapi";
import { validatorParamsHook } from "../../common/validator";
import { getAuthenticatedUser } from "../../middlewares/auth";
import * as monitorService from "../../service/monitor.service";
import * as routes from "./monitor.routes";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.listOnlineUsers, async (c) => {
  const query = c.req.valid("query");
  const { items, pagination } = await monitorService.listOnlineUsers({
    username: query.username,
    sort: query.sort,
    page: query.page,
    limit: query.limit,
  });
  return c.json({ data: items, pagination }, 200);
});

route.openapi(routes.forceOffline, async (c) => {
  const { id } = c.req.valid("param");
  await monitorService.forceOffline(id, getAuthenticatedUser(c));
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
  await monitorService.deleteLoginLogs(body.ids);
  return c.body(null, 204);
});

route.openapi(routes.clearLoginLogs, async (c) => {
  await monitorService.clearLoginLogs();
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
  await monitorService.deleteSystemLogs(body.ids);
  return c.body(null, 204);
});

route.openapi(routes.clearSystemLogs, async (c) => {
  await monitorService.clearSystemLogs();
  return c.body(null, 204);
});

route.openapi(routes.getSystemLogDetail, async (c) => {
  const { id } = c.req.valid("param");
  const data = await monitorService.getSystemLogDetail(id);
  return c.json({ data }, 200);
});
