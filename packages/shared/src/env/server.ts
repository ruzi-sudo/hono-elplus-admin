import { z } from "zod";
import {
  portSchema,
  positiveIntegerSchema,
  booleanSchema,
  httpUrlSchema,
  nodeEnvSchema
} from "./base.ts";
import { databaseEnvSchema } from "./database.ts";

/** Server startup contract, including the configuration used by downstream services. */
export const serverEnvSchema = databaseEnvSchema
  .extend({
    NODE_ENV: nodeEnvSchema,
    PORT: portSchema.default(8080),
    REDIS_URL: z
      .string()
      .url()
      .refine(value => {
        if (!URL.canParse(value)) return false;
        const url = new URL(value);
        return (url.protocol === "redis:" || url.protocol === "rediss:") && !!url.hostname;
      })
      .default("redis://127.0.0.1:6379"),
    BETTER_AUTH_URL: httpUrlSchema.optional(),
    BETTER_AUTH_SECRET: z.string().trim().min(32),
    TRUST_PROXY: booleanSchema.default(false),
    ENABLE_PUBLIC_REGISTRATION: booleanSchema.default(false),
    ENABLE_IP_GEOLOCATION: booleanSchema.default(false),
    IP_GEOLOCATION_URL: z
      .string()
      .trim()
      .default("")
      .refine(value => {
        if (!value) return true;
        try {
          const url = new URL(value);
          return (
            url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash
          );
        } catch {
          return false;
        }
      }),
    ENABLE_REDIS_EXPIRATION_LISTENER: booleanSchema.default(true),
    ACCESS_TOKEN_TTL_SECONDS: positiveIntegerSchema.default(24 * 60 * 60),
    REFRESH_TOKEN_TTL_SECONDS: positiveIntegerSchema.default(7 * 24 * 60 * 60),
    CORS_ORIGINS: z
      .string()
      .default("http://localhost:8848,http://127.0.0.1:8848")
      .transform(value =>
        value
          .split(",")
          .map(origin => origin.trim())
          .filter(Boolean)
      )
      .pipe(z.array(httpUrlSchema))
  })
  .superRefine((value, ctx) => {
    if (value.ENABLE_IP_GEOLOCATION && !value.IP_GEOLOCATION_URL) {
      ctx.addIssue({
        code: "custom",
        path: ["IP_GEOLOCATION_URL"],
        message: "Required when geolocation is enabled"
      });
    }
  });
