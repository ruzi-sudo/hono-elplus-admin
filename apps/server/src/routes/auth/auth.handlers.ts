import { OpenAPIHono } from "@hono/zod-openapi";
import { success } from "../../common/response";
import { validatorParamsHook } from "../../common/validator";
import * as routes from "./auth.routes";
import * as authService from "../../service/auth.service";
import { getClientIp } from "../../service/ip.service";

export const route = new OpenAPIHono({
  defaultHook: (result, c) => validatorParamsHook(result, c)
});

route.openapi(routes.login, async c => {
  const body = c.req.valid("json");
  const data = await authService.login(body.username, body.password, c.req.raw, {
    ip: getClientIp(c),
    ua: c.req.header("user-agent") || ""
  });
  return c.json(success(c, data), 200);
});

route.openapi(routes.register, async c => {
  const body = c.req.valid("json");
  const data = await authService.register(
    body.username,
    body.email,
    body.password,
    body.confirmPassword
  );
  return c.json(success(c, data), 200);
});

route.openapi(routes.refreshToken, async c => {
  const body = c.req.valid("json");
  const data = await authService.refreshToken(body.refreshToken, c.req.raw);
  return c.json(success(c, data), 200);
});
