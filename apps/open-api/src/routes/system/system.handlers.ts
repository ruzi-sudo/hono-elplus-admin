import { OpenAPIHono } from "@hono/zod-openapi";
import type { RedisClientManager } from "@hono-elplus-admin/redis";
import { validatorParamsHook } from "../../common/validator";
import { openApiRedisManager } from "../../service/redis-client";
import type { OpenApiEnv } from "../../types/hono";
import { getHealthRoute, getMetaRoute } from "./system.routes";
import { checkHealthStatus, getServiceMeta } from "./system.service";

export function createSystemRoute(
  redisManager: RedisClientManager = openApiRedisManager,
) {
  const systemRoute = new OpenAPIHono<OpenApiEnv>({
    defaultHook: validatorParamsHook,
  });

  systemRoute.openapi(getHealthRoute, async (c) => {
    const data = await checkHealthStatus(redisManager);
    c.header("Cache-Control", "no-store");
    return c.json({ data }, 200);
  });

  systemRoute.openapi(getMetaRoute, (c) => {
    const data = getServiceMeta();
    c.header("Cache-Control", "no-store");
    return c.json({ data }, 200);
  });

  return systemRoute;
}

export const route = createSystemRoute();
