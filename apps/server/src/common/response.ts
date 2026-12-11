import type { Context } from "hono";
import { apiEnvelope, apiLocale, BIZ_CODE } from "@hono-elplus-admin/shared";

/** Build a declared success envelope without changing Hono's response methods. */
export function success<T>(c: Context, data: T) {
  return {
    ...apiEnvelope(
      BIZ_CODE.OK,
      c.get("requestId") as string,
      apiLocale(c.req.header("accept-language")),
      {},
      data
    ),
    data
  };
}
