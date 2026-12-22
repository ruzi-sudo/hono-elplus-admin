import { OpenAPIHono } from "@hono/zod-openapi";
import { validatorParamsHook } from "../../common/validator";
import * as routes from "./monitor.routes";
import * as monitorService from "../../service/monitor.service";
import { getAuth } from "../../auth";
import { getAuthenticatedUser } from "../../middlewares/auth";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.onlineLogs, async (c) => {
  const body = c.req.valid("json");
  const data = await monitorService.listOnlineUsers({
    username: body.username,
    sortBy: body.sortBy,
    sortOrder: body.sortOrder,
    pageNum: body.pageNum,
    pageSize: body.pageSize,
  });
  return c.json({ code: 0, message: "操作成功", data });
});

route.openapi(routes.loginLogs, async (c) => {
  const body = c.req.valid("json");
  const data = await monitorService.listLoginLogs({
    username: body.username,
    status: body.status,
    sortBy: body.sortBy,
    sortOrder: body.sortOrder,
    pageNum: body.pageNum,
    pageSize: body.pageSize,
  });
  return c.json({ code: 0, message: "操作成功", data });
});

route.openapi(routes.systemLogs, async (c) => {
  const body = c.req.valid("json");
  const data = await monitorService.listSystemLogs({
    module: body.module,
    sortBy: body.sortBy,
    sortOrder: body.sortOrder,
    pageNum: body.pageNum,
    pageSize: body.pageSize,
  });
  return c.json({ code: 0, message: "操作成功", data });
});

route.openapi(routes.systemLogsDetail, async (c) => {
  const body = c.req.valid("json");
  const data = await monitorService.getSystemLogDetail(body.id);
  if (!data) {
    return c.json({ code: 10003, message: "日志不存在", data: {} }, 404);
  }
  return c.json({ code: 0, message: "操作成功", ...data });
});

route.openapi(routes.forceOffline, async (c) => {
  const body = c.req.valid("json");
  try {
    await monitorService.forceOffline(body.id, getAuthenticatedUser(c));
    return c.json({ code: 0, message: "操作成功", data: {} });
  } catch (err: any) {
    return c.json(
      { code: err.code || 10001, message: err.message || "强退失败", data: {} },
      err.status || 400,
    );
  }
});

route.openapi(routes.userLogout, async (c) => {
  getAuthenticatedUser(c);
  const auth = await getAuth(c.req.raw);
  await auth.api.signOut({ headers: c.req.raw.headers });
  const authHeader = c.req.header("Authorization") || "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  await monitorService.logoutCurrentSession(token);
  return c.json({ code: 0, message: "操作成功", data: {} });
});

route.openapi(routes.deleteSystemLogs, async (c) => {
  const body = c.req.valid("json");
  await monitorService.deleteSystemLogs(body.ids);
  return c.json({ code: 0, message: "操作成功", data: {} });
});

route.openapi(routes.clearSystemLogs, async (c) => {
  await monitorService.clearSystemLogs();
  return c.json({ code: 0, message: "操作成功", data: {} });
});

route.openapi(routes.deleteLoginLogs, async (c) => {
  const body = c.req.valid("json");
  await monitorService.deleteLoginLogs(body.ids);
  return c.json({ code: 0, message: "操作成功", data: {} });
});

route.openapi(routes.clearLoginLogs, async (c) => {
  await monitorService.clearLoginLogs();
  return c.json({ code: 0, message: "操作成功", data: {} });
});
