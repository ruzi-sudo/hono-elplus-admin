import { createRoute } from "@hono/zod-openapi";
import {
  BadRequestResponse,
  ConflictResponse,
  ForbiddenResponse,
  InternalErrorResponse,
  ServiceUnavailableResponse,
  TooManyRequestsResponse,
  UnauthorizedResponse,
  ValidationErrorResponse,
} from "../../common/schemas";
import {
  CreateRegistrationBodySchema,
  CreateSessionBodySchema,
  RefreshTokenBodySchema,
  RefreshTokenResponseSchema,
  RegistrationResponseSchema,
  SessionResponseSchema,
} from "./auth.schemas";

export const createSession = createRoute({
  method: "post",
  path: "/auth/sessions",
  tags: ["auth"],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: CreateSessionBodySchema } },
    },
  },
  responses: {
    201: {
      description: "Authentication session created",
      content: { "application/json": { schema: SessionResponseSchema } },
    },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    422: ValidationErrorResponse,
    429: TooManyRequestsResponse,
    500: InternalErrorResponse,
    503: ServiceUnavailableResponse,
  },
});

export const createRegistration = createRoute({
  method: "post",
  path: "/auth/registrations",
  tags: ["auth"],
  request: {
    body: {
      required: true,
      content: {
        "application/json": { schema: CreateRegistrationBodySchema },
      },
    },
  },
  responses: {
    201: {
      description: "User account registered",
      content: { "application/json": { schema: RegistrationResponseSchema } },
    },
    400: BadRequestResponse,
    403: ForbiddenResponse,
    409: ConflictResponse,
    422: ValidationErrorResponse,
    429: TooManyRequestsResponse,
    500: InternalErrorResponse,
  },
});

export const refreshToken = createRoute({
  method: "post",
  path: "/auth/tokens",
  tags: ["auth"],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: RefreshTokenBodySchema } },
    },
  },
  responses: {
    200: {
      description: "Access token refreshed",
      content: { "application/json": { schema: RefreshTokenResponseSchema } },
    },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    422: ValidationErrorResponse,
    429: TooManyRequestsResponse,
    500: InternalErrorResponse,
    503: ServiceUnavailableResponse,
  },
});

export const deleteCurrentSession = createRoute({
  method: "delete",
  path: "/auth/sessions/current",
  tags: ["auth"],
  responses: {
    204: { description: "Current session revoked" },
    401: UnauthorizedResponse,
    500: InternalErrorResponse,
  },
});
