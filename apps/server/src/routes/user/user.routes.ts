import { createRoute } from "@hono/zod-openapi";
import { z } from "@hono/zod-openapi";
import { ListUsersQuerySchema } from "./user.schemas";
import {
  ErrorResponseSchema,
  ForbiddenResponse,
  successResponse,
  pageSchema
} from "../../common/schemas";
import { UserListItemSchema } from "./user.responses";
import {
  CreateUserSchema,
  UpdateUserSchema,
  PasswordSchema
} from "@hono-elplus-admin/shared/validation";

export const listUsers = createRoute({
  method: "post",
  path: "/user",
  tags: ["user"],
  request: {
    body: { content: { "application/json": { schema: ListUsersQuerySchema } } }
  },
  responses: {
    200: successResponse("用户列表", pageSchema(UserListItemSchema)),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});
export const createUser = createRoute({
  method: "post",
  path: "/user/create",
  tags: ["user"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: CreateUserSchema
        }
      }
    }
  },
  responses: {
    200: successResponse("创建成功", z.object({ id: z.number() })),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const listAllRoles = createRoute({
  method: "get",
  path: "/list-all-role",
  tags: ["user"],
  responses: {
    200: successResponse("所有角色列表", z.array(z.object({ id: z.number(), name: z.string() }))),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const listRoleIds = createRoute({
  method: "post",
  path: "/list-role-ids",
  tags: ["user"],
  request: {
    body: {
      content: {
        "application/json": { schema: z.object({ userId: z.number() }) }
      }
    }
  },
  responses: {
    200: successResponse("用户的角色ID列表", z.array(z.number())),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const updateUser = createRoute({
  method: "post",
  path: "/user/update",
  tags: ["user"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: UpdateUserSchema
        }
      }
    }
  },
  responses: {
    200: successResponse("修改成功", z.object({})),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const deleteUser = createRoute({
  method: "post",
  path: "/user/delete",
  tags: ["user"],
  request: {
    body: {
      content: { "application/json": { schema: z.object({ id: z.number() }) } }
    }
  },
  responses: {
    200: successResponse("删除成功", z.object({})),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const batchDeleteUser = createRoute({
  method: "post",
  path: "/user/batch-delete",
  tags: ["user"],
  request: {
    body: {
      content: {
        "application/json": { schema: z.object({ ids: z.array(z.number()) }) }
      }
    }
  },
  responses: {
    200: successResponse("批量删除成功", z.object({})),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});

export const resetPassword = createRoute({
  method: "post",
  path: "/user/reset-password",
  tags: ["user"],
  request: {
    body: {
      content: {
        "application/json": {
          schema: z.object({
            id: z.number(),
            password: PasswordSchema
          })
        }
      }
    }
  },
  responses: {
    200: successResponse("重置成功", z.object({})),
    "401": {
      description: "未授权",
      content: { "application/json": { schema: ErrorResponseSchema } }
    },
    "403": ForbiddenResponse
  }
});
