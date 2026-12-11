import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { BIZ_CODE } from "@hono-elplus-admin/shared";
import type { BizCode, MessageParams } from "@hono-elplus-admin/shared";

export class ApiException extends HTTPException {
  public code: number;
  public params: MessageParams;

  constructor(
    code: number,
    status: ContentfulStatusCode,
    options?: {
      res?: Response;
      message?: string;
      cause?: unknown;
      params?: MessageParams;
    }
  ) {
    super(status, {
      ...options,
      message: options?.message || "Internal Server Error"
    });
    this.name = "ApiException";
    this.code = code;
    this.params = options?.params ?? {};
  }
}

export class UnauthorizedException extends ApiException {
  constructor(code: BizCode = BIZ_CODE.SESSION_EXPIRED) {
    super(code, 401);
    this.name = "UnauthorizedException";
  }
}

export class ForbiddenException extends ApiException {
  constructor(code: BizCode = BIZ_CODE.PERMISSION_DENIED) {
    super(code, 403);
    this.name = "ForbiddenException";
  }
}

export class ParamsException extends ApiException {
  constructor(code: BizCode = BIZ_CODE.INVALID_PARAMS) {
    super(code, 400);
    this.name = "ParamsException";
  }
}

/** 依赖暂时不可用，不代表客户端凭证失效。 */
export class ServiceUnavailableException extends ApiException {
  constructor(code: BizCode = BIZ_CODE.SERVICE_UNAVAILABLE, cause?: unknown) {
    super(code, 503, { cause });
    this.name = "ServiceUnavailableException";
  }
}

/** 登录尝试被限流。 */
export class TooManyRequestsException extends ApiException {
  constructor(code: BizCode = BIZ_CODE.TOO_MANY_REQUESTS) {
    super(code, 429);
    this.name = "TooManyRequestsException";
  }
}
