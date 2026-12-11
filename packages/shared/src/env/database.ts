import { z } from "zod";
import { portSchema } from "./base.ts";

/** Shared MySQL environment contract; parsing never reads process state or opens connections. */
export const databaseEnvSchema = z.object({
  DB_HOST: z.string().min(1).default("127.0.0.1"),
  DB_PORT: portSchema.default(3306),
  DB_USER: z.string().min(1).default("root"),
  DB_PASSWORD: z.string().default(""),
  DB_NAME: z.string().min(1).default("hono_elplus_admin")
});
