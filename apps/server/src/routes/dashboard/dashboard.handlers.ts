import { OpenAPIHono } from "@hono/zod-openapi";
import { validatorParamsHook } from "../../common/validator";
import { getAuthenticatedUser } from "../../middlewares/auth";
import * as authService from "../../service/auth.service";
import * as dashboardService from "../../service/dashboard.service";
import * as userService from "../../service/user.service";
import * as routes from "./dashboard.routes";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c),
});

route.openapi(routes.listDashboardCards, async (c) => {
  const data = dashboardService.listDashboardCards();
  return c.json({ data }, 200);
});

route.openapi(routes.listMapPoints, async (c) => {
  const data = dashboardService.listMapPoints();
  return c.json({ data }, 200);
});

route.openapi(routes.getProfile, async (c) => {
  const user = getAuthenticatedUser(c);
  const data = await dashboardService.getProfile(user.userId);
  return c.json({ data }, 200);
});

route.openapi(routes.updateProfile, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = c.req.valid("json");
  await userService.updateUser({
    id: user.userId,
    username: body.username,
    email: body.email,
    remark: body.remark,
  });
  const data = await dashboardService.getProfile(user.userId);
  return c.json({ data }, 200);
});

route.openapi(routes.changeProfilePassword, async (c) => {
  const user = getAuthenticatedUser(c);
  const body = c.req.valid("json");
  await authService.changeOwnPassword(
    user.userId,
    body.currentPassword,
    body.password,
  );
  return c.body(null, 204);
});
