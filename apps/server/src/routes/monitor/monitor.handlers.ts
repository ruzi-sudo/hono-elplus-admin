import { OpenAPIHono } from "@hono/zod-openapi";
import { success } from "../../common/response";
import { validatorParamsHook } from "../../common/validator";
import * as routes from "./monitor.routes";
import * as monitorService from "../../service/monitor.service";
import { ApiException } from "../../common/exception";
import { BIZ_CODE } from "@hono-elplus-admin/shared";
import { getAuthenticatedUser } from "../../middlewares/auth";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c)
});

route.openapi(routes.onlineLogs, async c => {
  const body = c.req.valid("json");
  const data = await monitorService.listOnlineUsers({
    username: body.username,
    sortBy: body.sortBy,
    sortOrder: body.sortOrder,
    pageNum: body.pageNum,
    pageSize: body.pageSize
  });
  return c.json(success(c, data));
});

route.openapi(routes.loginLogs, async c => {
  const body = c.req.valid("json");
  const data = await monitorService.listLoginLogs({
    username: body.username,
    status: body.status,
    sortBy: body.sortBy,
    sortOrder: body.sortOrder,
    pageNum: body.pageNum,
    pageSize: body.pageSize
  });
  return c.json(success(c, data));
});

route.openapi(routes.systemLogs, async c => {
  const body = c.req.valid("json");
  const data = await monitorService.listSystemLogs({
    module: body.module,
    sortBy: body.sortBy,
    sortOrder: body.sortOrder,
    pageNum: body.pageNum,
    pageSize: body.pageSize
  });
  return c.json(success(c, data));
});

route.openapi(routes.systemLogsDetail, async c => {
  const body = c.req.valid("json");
  const data = await monitorService.getSystemLogDetail(body.id);
  if (!data) {
    throw new ApiException(BIZ_CODE.RESOURCE_ERROR, 404);
  }
  return c.json(success(c, data));
});

route.openapi(routes.forceOffline, async c => {
  const body = c.req.valid("json");
  await monitorService.forceOffline(body.id);
  return c.json(success(c, {}));
});

route.openapi(routes.userLogout, async c => {
  const user = getAuthenticatedUser(c);
  await monitorService.forceOfflineByUserId(user.userId);
  return c.json(success(c, {}));
});

route.openapi(routes.deleteSystemLogs, async c => {
  const body = c.req.valid("json");
  await monitorService.deleteSystemLogs(body.ids);
  return c.json(success(c, {}));
});

route.openapi(routes.clearSystemLogs, async c => {
  await monitorService.clearSystemLogs();
  return c.json(success(c, {}));
});

route.openapi(routes.deleteLoginLogs, async c => {
  const body = c.req.valid("json");
  await monitorService.deleteLoginLogs(body.ids);
  return c.json(success(c, {}));
});

route.openapi(routes.clearLoginLogs, async c => {
  await monitorService.clearLoginLogs();
  return c.json(success(c, {}));
});
