import type { Context, ErrorHandler } from "hono";
import { HTTPException } from "hono/http-exception";
import type { HTTPResponseError } from "hono/types";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ApiException } from "../common/exception";

function stripControlChars(value: string): string {
  return value.replace(/[\r\n\u0000-\u001f\u007f]+/g, " ").trim();
}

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

  const safeName = stripControlChars(err?.name || "Error");
  const safeMessage = stripControlChars(err?.message || "Unknown error");
  console.error(`[OpenAPI][Error] ${safeName}: ${safeMessage}`);

  return c.json(
    {
      code: 500,
      message: "Internal server error",
    },
    500,
  );
};
