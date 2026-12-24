import { createRoute } from "@hono/zod-openapi";
import {
  BadRequestResponse,
  ConflictResponse,
  ForbiddenResponse,
  InternalErrorResponse,
  NotFoundResponse,
  UnauthorizedResponse,
  ValidationErrorResponse,
} from "../../common/schemas";
import {
  AsyncRoutesResponseSchema,
  CreateMenuBodySchema,
  CreateMenuResponseSchema,
  ListMenuOptionsResponseSchema,
  ListMenusResponseSchema,
  MenuDetailResponseSchema,
  MenuIdParamSchema,
  ReorderMenusBodySchema,
  UpdateMenuBodySchema,
} from "./menu.schemas";

const MENU_ITEM_EXAMPLE = {
  id: 8,
  parentId: 5,
  menuType: 0,
  title: "menus.pureSystemMenu",
  name: "SystemMenu",
  path: "/system/menu/index",
  component: "views/system/menu/index.vue",
  rank: 3,
  redirect: "",
  icon: "ep/menu",
  extraIcon: "",
  enterTransition: "",
  leaveTransition: "",
  activePath: "",
  auths: "",
  keepAlive: false,
  hiddenTag: false,
  fixedTag: false,
  showLink: true,
  showParent: false,
  status: 1,
};

export const listMenus = createRoute({
  method: "get",
  path: "/menus",
  tags: ["菜单与路由"],
  summary: "查询全部菜单与按钮列表",
  description:
    "按 (parentId, menuType, rank, id) 顺序返回一维菜单与按钮数组，前端按 parentId 组装树形表格。",
  responses: {
    200: {
      description: "菜单列表查询成功",
      content: {
        "application/json": {
          schema: ListMenusResponseSchema,
          example: { data: [MENU_ITEM_EXAMPLE] },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    500: InternalErrorResponse,
  },
});

export const listMenuOptions = createRoute({
  method: "get",
  path: "/menus/options",
  tags: ["菜单与路由"],
  summary: "查询角色授权菜单树选项",
  description:
    "用于「角色管理 → 权限配置」抽屉，按排序返回全量节点并附带 assignable 标记指示当前操作人可授予的范围。",
  responses: {
    200: {
      description: "角色菜单选项查询成功",
      content: {
        "application/json": {
          schema: ListMenuOptionsResponseSchema,
          example: {
            data: [
              {
                id: 8,
                parentId: 5,
                menuType: 0,
                title: "menus.pureSystemMenu",
                path: "/system/menu/index",
                component: "views/system/menu/index.vue",
                showLink: true,
                status: 1,
                assignable: true,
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

export const reorderMenus = createRoute({
  method: "put",
  path: "/menus/order",
  tags: ["菜单与路由"],
  summary: "调整同级菜单显示顺序",
  description:
    "仅超级管理员且具备 system-menu:edit 权限可调用。事务内校验全部 ID 均属于同一 parentId 且为菜单类型（menuType=0，禁止重排按钮菜单或跨父级拖拽），并按顺序重排连续 rank。",
  request: {
    body: {
      required: true,
      description: "同级菜单排序参数",
      content: {
        "application/json": {
          schema: ReorderMenusBodySchema,
          example: { parentId: 5, orderedIds: [8, 6, 7, 14] },
        },
      },
    },
  },
  responses: {
    204: { description: "同级菜单显示顺序更新成功（无响应体）" },
    400: {
      description: "包含按钮菜单、跨父级菜单或重复 ID",
      content: {
        "application/json": {
          schema: BadRequestResponse.content["application/json"].schema,
          example: { code: 400, message: "Button-type menus cannot be reordered" },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: {
      description: "同级菜单列表已发生并发变更，请刷新后重试",
      content: {
        "application/json": {
          schema: ConflictResponse.content["application/json"].schema,
          example: {
            code: 409,
            message: "Menu list changed, please refresh and try again",
          },
        },
      },
    },
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const getMenu = createRoute({
  method: "get",
  path: "/menus/{id}",
  tags: ["菜单与路由"],
  summary: "获取菜单详情",
  description: "按菜单 ID 查询单个菜单页面或按钮节点的完整配置。",
  request: {
    params: MenuIdParamSchema,
  },
  responses: {
    200: {
      description: "菜单详情查询成功",
      content: {
        "application/json": {
          schema: MenuDetailResponseSchema,
          example: { data: MENU_ITEM_EXAMPLE },
        },
      },
    },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const createMenu = createRoute({
  method: "post",
  path: "/menus",
  tags: ["菜单与路由"],
  summary: "新增菜单或按钮",
  description:
    "仅超级管理员可调用，支持创建顶级目录、子页面或按钮权限节点，严格校验站内路径、组件路径、路由名唯一性与图标标识安全性。",
  request: {
    body: {
      required: true,
      description: "新增菜单或按钮参数",
      content: {
        "application/json": {
          schema: CreateMenuBodySchema,
          example: {
            parentId: 5,
            menuType: 0,
            title: "menus.pureSystemMenu",
            name: "SystemMenu",
            path: "/system/menu/index",
            component: "views/system/menu/index.vue",
            rank: 3,
            icon: "ep/menu",
            showLink: 1,
            status: 1,
          },
        },
      },
    },
  },
  responses: {
    201: {
      description: "菜单或按钮创建成功",
      content: {
        "application/json": {
          schema: CreateMenuResponseSchema,
          example: { data: { id: 125 } },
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

export const updateMenu = createRoute({
  method: "patch",
  path: "/menus/{id}",
  tags: ["菜单与路由"],
  summary: "更新菜单或按钮",
  description:
    "仅超级管理员可调用，支持局部更新菜单属性或启停状态；若该页面被角色配置为默认首页且变更会导致不可达，则返回 409 阻止。",
  request: {
    params: MenuIdParamSchema,
    body: {
      required: true,
      description: "局部更新菜单参数",
      content: {
        "application/json": {
          schema: UpdateMenuBodySchema,
          example: {
            title: "menus.pureSystemMenu",
            rank: 2,
            status: 1,
          },
        },
      },
    },
  },
  responses: {
    200: {
      description: "菜单更新成功",
      content: {
        "application/json": {
          schema: MenuDetailResponseSchema,
          example: { data: MENU_ITEM_EXAMPLE },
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

export const deleteMenu = createRoute({
  method: "delete",
  path: "/menus/{id}",
  tags: ["菜单与路由"],
  summary: "删除菜单及其子节点",
  description:
    "仅超级管理员可调用，级联删除目标菜单及其下属所有子菜单/按钮与角色授权；若子树中存在角色默认首页则返回 409 拒绝删除。",
  request: {
    params: MenuIdParamSchema,
  },
  responses: {
    204: { description: "菜单删除成功（无响应体）" },
    401: UnauthorizedResponse,
    403: ForbiddenResponse,
    404: NotFoundResponse,
    409: ConflictResponse,
    422: ValidationErrorResponse,
    500: InternalErrorResponse,
  },
});

export const listAsyncRoutes = createRoute({
  method: "get",
  path: "/routes",
  tags: ["菜单与路由"],
  summary: "获取当前用户动态路由与权限快照",
  description:
    "根据当前登录用户的唯一角色实时构建有序侧边栏路由树、无权访问页面列表（用于原地 403）、按钮权限、接口权限与角色首页。",
  responses: {
    200: {
      description: "动态路由与权限快照查询成功",
      content: {
        "application/json": {
          schema: AsyncRoutesResponseSchema,
          example: {
            data: {
              routes: [
                {
                  path: "/welcome",
                  name: "Welcome",
                  component: "views/welcome/index.vue",
                  meta: {
                    icon: "ep/home-filled",
                    title: "menus.pureHome",
                    rank: 0,
                    showLink: true,
                    keepAlive: false,
                    hiddenTag: false,
                    fixedTag: false,
                  },
                },
              ],
              forbiddenPaths: [],
              role: "admin",
              permissions: ["*:*:*"],
              apiPermissions: ["*"],
              homePath: "/welcome",
            },
          },
        },
      },
    },
    401: UnauthorizedResponse,
    500: InternalErrorResponse,
  },
});
