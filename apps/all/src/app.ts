import { Hono, type Env, type Context } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { serveStatic } from "@hono/node-server/serve-static";
import path from "node:path";

/** Compose isolated API fetch handlers; only extensionless HTML navigation may use the SPA fallback. */
export function createCombinedApp(options: {
  management: Hono<any>;
  openapi: Hono<any>;
  staticRoot: string;
  readiness: () => Promise<void>;
}) {
  const app = new Hono<Env>();
  app.use("*", secureHeaders());
  app.get("/health", c => c.json({ status: "ok" }));
  app.get("/ready", async c => {
    try {
      await options.readiness();
      return c.json({ status: "ready" });
    } catch {
      return c.json({ status: "unavailable" }, 503);
    }
  });
  const management = (c: Context) => options.management.fetch(c.req.raw, c.env);
  app.all("/api", management);
  app.all("/api/*", management);
  app.all("/openapi", c => c.redirect("/openapi/", 308));
  app.all("/openapi/*", c => {
    const url = new URL(c.req.url);
    url.pathname = url.pathname.slice("/openapi".length);
    return options.openapi.fetch(new Request(url, c.req.raw), c.env);
  });
  app.use("*", async (c, next) => {
    let pathname: string;
    try {
      pathname = decodeURIComponent(c.req.path);
    } catch {
      return c.notFound();
    }
    if (pathname.includes("\\") || pathname.split("/").some(part => part.startsWith(".")))
      return c.notFound();
    c.header(
      "Cache-Control",
      pathname.startsWith("/static/") ? "public, max-age=31536000, immutable" : "no-cache"
    );
    await next();
  });
  app.use("*", serveStatic({ root: options.staticRoot }));
  app.get("*", async (c, next) => {
    if (
      c.req.path.startsWith("/static/") ||
      path.posix.extname(c.req.path) ||
      !c.req.header("accept")?.includes("text/html")
    )
      return c.notFound();
    return serveStatic({ path: path.join(options.staticRoot, "index.html") })(c, next);
  });
  return app;
}
