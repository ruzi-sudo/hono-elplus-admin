import type { OpenAPIHono } from "@hono/zod-openapi";
import { apiReference } from "@scalar/hono-api-reference";

export function setupOpenapi(
  app: OpenAPIHono,
  title: string,
  version: string,
) {
  app.doc31("/docs/openapi.json", () => ({
    openapi: "3.1.0",
    info: {
      title,
      version,
      description: "PureAdmin RESTful Management API",
    },
    servers: [{ url: "/", description: "Current server" }],
  }));

  app.get(
    "/docs",
    apiReference({
      theme: "solarized",
      spec: {
        url: "/api/v1/docs/openapi.json",
      },
      defaultHttpClient: {
        targetKey: "js",
        clientKey: "fetch",
      },
    }),
  );
}
