import type { Context, ErrorHandler } from "hono";
import type { HTTPResponseError } from "hono/types";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { ApiException } from "../common/exception";

export const errorHandler: ErrorHandler = (
  err: Error | HTTPResponseError,
  c: Context,
) => {
  const errObj = err as unknown as {
    name?: string;
    message?: string;
    code?: unknown;
    status?: unknown;
  };
  console.error(`[Error] ${errObj?.name || "Error"}: ${errObj?.message || err}`);

  if (err instanceof ApiException) {
    return c.json(
      {
        code: err.code,
        message: err.message,
        data: {},
      },
      err.status,
    );
  }

  if (
    errObj &&
    typeof errObj.code === "number" &&
    typeof errObj.status === "number" &&
    errObj.status >= 400 &&
    errObj.status <= 599
  ) {
    return c.json(
      {
        code: errObj.code,
        message: errObj.message || "请求失败",
        data: {},
      },
      errObj.status as ContentfulStatusCode,
    );
  }

  // Default error
  return c.json(
    {
      code: -1,
      message:
        process.env.NODE_ENV === "production" ? "服务器内部错误" : err.message,
      data: {},
    },
    500,
  );
};
