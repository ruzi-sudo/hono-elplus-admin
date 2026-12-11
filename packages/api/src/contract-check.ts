import type { paths as ServerPaths } from "./server.d.ts";
import type { paths as OpenApiPaths } from "./openapi.d.ts";
import type {
  LoginDataSchema,
  LoginBodySchema,
  RefreshDataSchema
} from "@hono-elplus-admin/shared/validation";

type Assert<T extends true> = T;
type LoginInput = ServerPaths["/api/login"]["post"]["requestBody"]["content"]["application/json"];
type LoginData =
  ServerPaths["/api/login"]["post"]["responses"][200]["content"]["application/json"]["data"];
type RefreshData =
  ServerPaths["/api/refresh-token"]["post"]["responses"][200]["content"]["application/json"]["data"];

/** Compile-time consumer proof: generated contracts retain required operations and input fields. */
export type ContractChecks = [
  Assert<Required<typeof LoginBodySchema._output> extends LoginInput ? true : false>,
  Assert<LoginData extends Required<typeof LoginDataSchema._output> ? true : false>,
  Assert<Required<typeof LoginDataSchema._output> extends LoginData ? true : false>,
  Assert<RefreshData extends Required<typeof RefreshDataSchema._output> ? true : false>,
  Assert<Required<typeof RefreshDataSchema._output> extends RefreshData ? true : false>,
  Assert<"/api/login" extends keyof ServerPaths ? true : false>,
  Assert<"/v1/ping" extends keyof OpenApiPaths ? true : false>,
  Assert<
    ServerPaths["/api/login"]["post"]["requestBody"] extends {
      content: { "application/json": { username: string; password: string } };
    }
      ? true
      : false
  >
];
