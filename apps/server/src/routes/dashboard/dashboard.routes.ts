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

const PROFILE_EXAMPLE = {
  id: 1,
  username: "admin",
  email: "admin@pureadmin.cn",
  status: 1,
  remark: "系统管理员",
  roleId: 1,
  roleCode: "admin",
  roleName: "超级管理员",
  description: "系统管理员",
};

export const listDashboardCards = createRoute({
  method: "get",
  path: "/dashboard/cards",
  tags: ["仪表盘与个人中心"],
  summary: "获取首页服务卡片列表",
  description: "返回首页仪表盘展示的服务卡片目录数据。",
  responses: {
    200: {
      description: "服务卡片列表查询成功",
      content: {
        "application/json": {
          schema: DashboardCardsResponseSchema,
          example: {
            data: [
              {
                index: 1,
                isSetup: true,
                type: 1,
                banner: "https://cdn.example.com/cards/auth.png",
                name: "身份认证中心",
                description: "提供统一的账号认证与会话管理能力",
              },
            ],
          },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const listMapPoints = createRoute({
  method: "get",
  path: "/dashboard/map-points",
  tags: ["仪表盘与个人中心"],
  summary: "获取首页地图点位数据",
  description: "返回首页地图组件所需的实时地理坐标与航向点位数据。",
  responses: {
    200: {
      description: "地图点位查询成功",
      content: {
        "application/json": {
          schema: MapPointsResponseSchema,
          example: {
            data: [
              {
                plateNumber: "粤B·88210",
                driver: "张伟",
                orientation: 120,
                lng: 114.0579,
                lat: 22.5431,
              },
            ],
          },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const getProfile = createRoute({
  method: "get",
  path: "/profile",
  tags: ["仪表盘与个人中心"],
  summary: "获取当前用户个人信息",
  description: "查询当前已登录账号的个人资料与唯一绑定角色信息。",
  responses: {
    200: {
      description: "个人信息查询成功",
      content: {
        "application/json": {
          schema: ProfileResponseSchema,
          example: { data: PROFILE_EXAMPLE },
        },
      },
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
  tags: ["仪表盘与个人中心"],
  summary: "更新当前用户个人信息",
  description: "修改当前登录用户的用户名、联系邮箱或个人备注。",
  request: {
    body: {
      required: true,
      description: "个人资料更新参数",
      content: {
        "application/json": {
          schema: UpdateProfileBodySchema,
          example: {
            username: "operator",
            email: "operator@company.com",
            remark: "平台运维负责人",
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: "个人信息更新成功",
      content: {
        "application/json": {
          schema: ProfileResponseSchema,
          example: { data: PROFILE_EXAMPLE },
        },
      },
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
  tags: ["仪表盘与个人中心"],
  summary: "修改当前用户密码",
  description:
    "校验旧密码并更新为符合强口令规则的新密码；受用户与 IP 双维限流保护，改密成功后将立即吊销该账号全部在线与休眠会话并清除刷新 Cookie。",
  request: {
    body: {
      required: true,
      description: "个人改密参数",
      content: {
        "application/json": {
          schema: ChangeProfilePasswordBodySchema,
          example: {
            currentPassword: "OldPass#2026",
            password: "NewStrongPass#2026",
          },
        },
      },
    },
  },
  responses: {
    204: { description: "密码修改成功并已吊销全部旧会话（无响应体）" },
    400: {
      description: "当前旧密码错误或新密码不符合复杂度规则",
      content: {
        "application/json": {
          schema: BadRequestResponse.content["application/json"].schema,
          example: { code: 400, message: "Current password is incorrect" },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    429: TooManyRequestsResponse,
    500: InternalErrorResponse,
  },
});
