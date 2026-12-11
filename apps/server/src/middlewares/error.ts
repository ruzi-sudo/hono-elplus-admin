import type { ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import {
  apiEnvelope,
  apiLocale,
  BIZ_CODE,
  isDependencyUnavailable,
  logEvent
} from "@hono-elplus-admin/shared";
import { ApiException } from "../common/exception";

/** Single error exit; driver text and arbitrary error properties are never public. */
export const errorHandler: ErrorHandler = (error, c) => {
  const requestId = (c.get("requestId") as string | undefined) ?? "";
  const status =
    error instanceof ApiException
      ? error.status
      : error instanceof HTTPException
        ? error.status
        : isDependencyUnavailable(error)
          ? 503
          : 500;
  const code =
    error instanceof ApiException
      ? error.code
      : status === 503
        ? BIZ_CODE.SERVICE_UNAVAILABLE
        : status === 504
          ? BIZ_CODE.GATEWAY_TIMEOUT
          : status === 400
            ? BIZ_CODE.INVALID_PARAMS
            : status;
  logEvent("server", "api.error", status >= 500 ? "error" : "warn", {
    requestId,
    method: c.req.method,
    path: c.req.path,
    status,
    code,
    errorType: error instanceof ApiException ? error.name : "UnhandledError"
  });
  return c.json(
    apiEnvelope(
      code,
      requestId,
      apiLocale(c.req.header("accept-language")),
      error instanceof ApiException ? error.params : {}
    ),
    status
  );
};
