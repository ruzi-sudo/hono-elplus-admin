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
  constructor(message = "Forbidden") {
    super(403, message);
    this.name = "ForbiddenException";
  }
}

export class NotFoundException extends ApiException {
  constructor(message = "Not found") {
    super(404, message);
    this.name = "NotFoundException";
  }
}

export class UnsupportedMediaTypeException extends ApiException {
  constructor(message = "Content-Type must be application/json") {
    super(415, message);
    this.name = "UnsupportedMediaTypeException";
  }
}

export class ValidationException extends ApiException {
  constructor(message = "Invalid request parameters") {
    super(422, message);
    this.name = "ValidationException";
  }
}

export class TooManyRequestsException extends ApiException {
  constructor(message = "Too many requests, please try again later") {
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
