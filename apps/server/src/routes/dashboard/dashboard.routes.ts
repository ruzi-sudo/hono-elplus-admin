import { createRoute } from "@hono/zod-openapi";
import {
  BadRequestResponse,
  ConflictResponse,
  ForbiddenResponse,
  InternalErrorResponse,
  NotFoundResponse,
  TooManyRequestsResponse,
  UnauthorizedResponse,
  ValidationErrorResponse,
} from "../../common/schemas";
import {
  ChangeProfilePasswordBodySchema,
  DashboardCardsResponseSchema,
  MapPointsResponseSchema,
  ProfileResponseSchema,
  UpdateProfileBodySchema,
} from "./dashboard.schemas";

export const listDashboardCards = createRoute({
  method: "get",
  path: "/dashboard/cards",
  tags: ["dashboard"],
  responses: {
    200: {
      description: "List of dashboard service cards",
      content: { "application/json": { schema: DashboardCardsResponseSchema } },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const listMapPoints = createRoute({
  method: "get",
  path: "/dashboard/map-points",
  tags: ["dashboard"],
  responses: {
    200: {
      description: "List of map telemetry points",
      content: { "application/json": { schema: MapPointsResponseSchema } },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const getProfile = createRoute({
  method: "get",
  path: "/profile",
  tags: ["profile"],
  responses: {
    200: {
      description: "Current user profile",
      content: { "application/json": { schema: ProfileResponseSchema } },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    500: InternalErrorResponse,
  },
});

export const updateProfile = createRoute({
  method: "patch",
  path: "/profile",
  tags: ["profile"],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: UpdateProfileBodySchema } },
    },
  },
  responses: {
    200: {
      description: "Current user profile updated",
      content: { "application/json": { schema: ProfileResponseSchema } },
    },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const changeProfilePassword = createRoute({
  method: "put",
  path: "/profile/password",
  tags: ["profile"],
  request: {
    body: {
      required: true,
      content: {
        "application/json": { schema: ChangeProfilePasswordBodySchema },
      },
    },
  },
  responses: {
    204: { description: "Current user password updated" },
    400: BadRequestResponse,
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    429: TooManyRequestsResponse,
    500: InternalErrorResponse,
  },
});
