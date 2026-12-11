import type { Server } from "@hono-elplus-admin/api";

type JsonBody<T> = T extends { content: { "application/json": infer Body } } ? Body : never;
type Endpoint<P extends keyof Server.paths, M extends keyof Server.paths[P]> = NonNullable<
  Server.paths[P][M]
>;

/** Request body from the generated server contract; UI form state stays separate. */
export type ApiBody<P extends keyof Server.paths, M extends keyof Server.paths[P] = "post"> =
  Endpoint<P, M> extends { requestBody?: infer Body } ? JsonBody<NonNullable<Body>> : never;

/** Successful JSON response from the generated server contract. */
export type ApiResponse<P extends keyof Server.paths, M extends keyof Server.paths[P] = "post"> =
  Endpoint<P, M> extends { responses: { 200: infer Response } } ? JsonBody<Response> : never;
