import type { OpenApiAppConfig } from "../common/signature";

export interface AuthenticatedOpenApiApp {
  appKey: string;
  name: string;
  scopes: ReadonlySet<string>;
}

export interface OpenApiVariables {
  requestId: string;
  openApiApp?: AuthenticatedOpenApiApp;
  requestBodySha256?: string;
}

export type OpenApiEnv = {
  Variables: OpenApiVariables;
};

export type AppRegistryResolver = (
  env?: NodeJS.ProcessEnv,
) => Map<string, OpenApiAppConfig>;
