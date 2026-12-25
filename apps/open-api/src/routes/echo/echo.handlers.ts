import { OpenAPIHono } from "@hono/zod-openapi";
import { UnauthorizedException } from "../../common/exception";
import { validatorParamsHook } from "../../common/validator";
import type { OpenApiEnv } from "../../types/hono";
import { createEchoRoute } from "./echo.routes";

export const route = new OpenAPIHono<OpenApiEnv>({
  defaultHook: validatorParamsHook,
});

route.openapi(createEchoRoute, (c) => {
  const app = c.get("openApiApp");
  if (!app) {
    throw new UnauthorizedException("Authentication required");
  }
  const body = c.req.valid("json");
  const metadataKeys = body.metadata
    ? Object.keys(body.metadata).toSorted()
    : [];

  c.header("Cache-Control", "no-store");
  return c.json(
    {
      data: {
        requestId: c.get("requestId"),
        appKey: app.appKey,
        message: body.message,
        metadataKeys,
        bodySha256: c.get("requestBodySha256") ?? "",
        receivedAt: new Date().toISOString(),
      },
    },
    200,
  );
});
