import type { Context, ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { HTTPResponseError } from "hono/types";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ApiException, isDuplicateKeyError } from "../common/exception";

export const errorHandler: ErrorHandler = (
  err: Error | HTTPResponseError,
  c: Context,
) => {
  if (err instanceof ApiException) {
    return c.json(
      {
        code: err.code,
        message: err.message,
      },
      err.status,
    );
  }

  if (err instanceof HTTPException) {
    const status = (
      err.status >= 400 && err.status <= 599 ? err.status : 500
    ) as ContentfulStatusCode;
    return c.json(
      {
        code: status,
        message:
          status >= 500
            ? "Internal server error"
            : err.message || "Request failed",
      },
      status,
    );
  }

  if (isDuplicateKeyError(err)) {
    return c.json(
      {
        code: 409,
        message: "Resource already exists",
      },
      409,
    );
  }

  const safeName = (err?.name || "Error")
    .replace(/[\r\n\u0000-\u001f\u007f]+/g, " ")
    .trim();
  const safeMessage = (err?.message || "Unknown error")
    .replace(/[\r\n\u0000-\u001f\u007f]+/g, " ")
    .trim();
  console.error(`[Error] ${safeName}: ${safeMessage}`);

  return c.json(
    {
      code: 500,
      message: "Internal server error",
    },
    500,
  );
};
