import { z } from "zod";

/** TCP port accepted by service listeners and database clients. */
export const portSchema = z.coerce.number().int().min(1).max(65535);
/** Positive safe integer for time-to-live configuration. */
export const positiveIntegerSchema = z.coerce.number().int().positive().safe();
/** Explicit environment boolean; arbitrary truthy strings are rejected. */
export const booleanSchema = z.enum(["true", "false"]).transform(value => value === "true");
/** Absolute HTTP(S) URL without reading process state. */
export const httpUrlSchema = z
  .string()
  .trim()
  .url()
  .refine(value => {
    return /^https?:\/\//i.test(value);
  });
/** Supported runtime environments and the existing development default. */
export const nodeEnvSchema = z.enum(["development", "production", "test"]).default("development");
