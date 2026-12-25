import { OpenAPIHono } from "@hono/zod-openapi";
import { validatorParamsHook } from "../../common/validator";
import type { OpenApiEnv } from "../../types/hono";
import { listAnnouncementsRoute } from "./announcements.routes";
import { listPublicAnnouncements } from "./announcements.service";

export const route = new OpenAPIHono<OpenApiEnv>({
  defaultHook: validatorParamsHook,
});

route.openapi(listAnnouncementsRoute, (c) => {
  const query = c.req.valid("query");
  const result = listPublicAnnouncements(query);
  c.header("Cache-Control", "public, max-age=60");
  return c.json(result, 200);
});
