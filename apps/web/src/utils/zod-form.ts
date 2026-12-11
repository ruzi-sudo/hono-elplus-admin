import type { FormItemRule } from "element-plus";
import type { ZodIssue, ZodTypeAny } from "zod";

/** Adapt a shared Zod schema to Element Plus without exposing Zod's default messages. */
export function zodFormRule(
  schema: ZodTypeAny,
  message: string | ((issue: ZodIssue) => string)
): FormItemRule {
  return {
    validator: (_rule, value: unknown, callback) => {
      const result = schema.safeParse(value);
      if (result.success) {
        callback();
        return;
      }
      const issue = result.error.issues[0];
      callback(new Error(typeof message === "function" ? message(issue) : message));
    }
  };
}
