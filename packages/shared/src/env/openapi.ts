import { z } from "zod";
import { httpUrlSchema, nodeEnvSchema, portSchema } from "./base.ts";

/** Public API environment contract; an empty key allowlist continues to deny all authentication. */
export const openapiEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema,
  OPENAPI_PORT: portSchema.default(8081),
  OPENAPI_CORS_ORIGINS: z
    .string()
    .default("")
    .transform(value =>
      value
        .split(",")
        .map(origin => origin.trim())
        .filter(Boolean)
    )
    .pipe(z.array(httpUrlSchema)),
  OPENAPI_API_KEYS: z
    .string()
    .default("")
    .transform(value =>
      value
        .split(",")
        .map(key => key.trim())
        .filter(Boolean)
    )
});
