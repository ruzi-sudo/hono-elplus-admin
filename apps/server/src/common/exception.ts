import { HTTPException } from "hono/http-exception";
import type { ContentfulStatusCode } from "hono/utils/http-status";

export class ApiException extends HTTPException {
  public readonly code: ContentfulStatusCode;

  constructor(
    status: ContentfulStatusCode,
    message: string,
    options?: {
      res?: Response;
      cause?: unknown;
    },
  ) {
    super(status, {
      res: options?.res,
      cause: options?.cause,
      message,
    });
    this.name = "ApiException";
    this.code = status;
  }
}

export class BadRequestException extends ApiException {
  constructor(message = "Invalid request parameters") {
    super(400, message);
    this.name = "BadRequestException";
  }
}

export class UnauthorizedException extends ApiException {
  constructor(message = "Unauthorized") {
    super(401, message);
    this.name = "UnauthorizedException";
  }
}

export class ForbiddenException extends ApiException {
  constructor(message = "Insufficient permissions") {
    super(403, message);
    this.name = "ForbiddenException";
  }
}

export class NotFoundException extends ApiException {
  constructor(message = "Resource not found") {
    super(404, message);
    this.name = "NotFoundException";
  }
}

export class ConflictException extends ApiException {
  constructor(message = "Resource conflict") {
    super(409, message);
    this.name = "ConflictException";
  }
}

export class ValidationException extends ApiException {
  constructor(message = "Invalid request parameters") {
    super(422, message);
    this.name = "ValidationException";
  }
}

export class TooManyRequestsException extends ApiException {
  constructor(message = "Too many requests") {
    super(429, message);
    this.name = "TooManyRequestsException";
  }
}

export class ServiceUnavailableException extends ApiException {
  constructor(message = "Service temporarily unavailable") {
    super(503, message);
    this.name = "ServiceUnavailableException";
  }
}

export function isDuplicateKeyError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const candidate = err as { code?: unknown; errno?: unknown; cause?: unknown };
  if (candidate.code === "ER_DUP_ENTRY" || candidate.errno === 1062) return true;
  if (candidate.cause) return isDuplicateKeyError(candidate.cause);
  return false;
}
