import type { Context } from "hono";
import type { ZodError } from "zod";
import { apiEnvelope, apiLocale, apiFieldErrors, BIZ_CODE } from "@hono-elplus-admin/shared";

export function validatorParamsHook(result: { success: boolean; error?: ZodError }, c: Context) {
  if (!result.success) {
    const locale = apiLocale(c.req.header("accept-language"));
    return c.json(
      apiEnvelope(
        BIZ_CODE.INVALID_PARAMS,
        c.get("requestId") as string,
        locale,
        {},
        null,
        apiFieldErrors(result.error?.issues ?? [], locale)
      ),
      400
    );
  }
}
