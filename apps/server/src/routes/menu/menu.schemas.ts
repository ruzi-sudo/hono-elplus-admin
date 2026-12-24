import { z } from "@hono/zod-openapi";
import { MAX_REORDER_MENU_IDS } from "../../common/constants";
import { toMarkdownEnumTable } from "../../common/openapi-helpers";
import {
  createDataResponseSchema,
  IdDataSchema,
  positiveIntParam,
} from "../../common/schemas";
import {
  isSafeComponentPath,
  isSafeIconName,
  isSafeInternalPath,
  isSafeRouteName,
} from "../../service/menu-validation";

const MENU_TYPE_DESC = toMarkdownEnumTable("菜单类型", [
  { value: 0, label: "菜单页面或目录" },
  { value: 1, label: "按钮权限" },
]);

const MENU_STATUS_DESC = toMarkdownEnumTable("菜单启用状态", [
  { value: 0, label: "停用" },
  { value: 1, label: "启用" },
]);

const binaryFlagDescription = (title: string) =>
  toMarkdownEnumTable(title, [
    { value: 0, label: "否" },
    { value: 1, label: "是" },
  ]);

const optionalBinaryFlag = (description: string, example: 0 | 1 = 0) =>
  z
    .preprocess(
      (value) => (typeof value === "boolean" ? (value ? 1 : 0) : value),
      z.coerce.number().int().min(0).max(1).optional(),
    )
    .openapi({ type: "integer", description, example });

export const MenuIdParamSchema = positiveIntParam("目标菜单 ID", 8);

export const CreateMenuBodySchema = z
  .object({
    parentId: z.coerce
      .number()
      .int()
      .min(0)
      .optional()
      .openapi({
        type: "integer",
        description: "上级菜单 ID（0 表示顶级菜单）",
        example: 5,
      }),
    menuType: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .default(0)
      .openapi({ type: "integer", description: MENU_TYPE_DESC, example: 0 }),
    title: z.string().trim().min(1).max(128).openapi({
      description: "菜单标题或多语言 Key",
      example: "menus.pureSystemMenu",
    }),
    name: z
      .string()
      .max(128)
      .refine(
        isSafeRouteName,
        "Route name must start with a letter and use alphanumeric, _ or -",
      )
      .optional()
      .openapi({ description: "唯一路由名称", example: "SystemMenu" }),
    path: z
      .string()
      .max(255)
      .refine(
        isSafeInternalPath,
        "Route path must be an internal path starting with /",
      )
      .optional()
      .openapi({
        description: "站内路由路径（必须以 / 开头）",
        example: "/system/menu/index",
      }),
    component: z
      .string()
      .max(255)
      .refine(
        isSafeComponentPath,
        "Component path must start with layout/ or views/ and end with .vue or .tsx",
      )
      .optional()
      .openapi({
        description: "前端视图组件路径（须以 layout/ 或 views/ 开头）",
        example: "views/system/menu/index.vue",
      }),
    rank: z.coerce
      .number()
      .int()
      .optional()
      .openapi({
        type: "integer",
        description: "同级显示排序号（越小越靠前）",
        example: 3,
      }),
    redirect: z
      .string()
      .max(255)
      .refine(
        isSafeInternalPath,
        "Redirect target must be an internal path starting with /",
      )
      .optional()
      .openapi({
        description: "目录默认重定向站内路径",
        example: "/system/user/index",
      }),
    icon: z
      .string()
      .max(64)
      .refine(
        isSafeIconName,
        "Menu icon must be a valid icon identifier without HTML or URLs",
      )
      .optional()
      .openapi({ description: "菜单图标标识", example: "ep/menu" }),
    extraIcon: z
      .string()
      .max(64)
      .refine(
        isSafeIconName,
        "Extra menu icon must be a valid icon identifier without HTML or URLs",
      )
      .optional()
      .openapi({ description: "菜单右侧附加图标标识", example: "ri/star-line" }),
    enterTransition: z
      .string()
      .max(64)
      .optional()
      .openapi({ description: "页面进场动画名称", example: "animate__fadeIn" }),
    leaveTransition: z
      .string()
      .max(64)
      .optional()
      .openapi({ description: "页面离场动画名称", example: "animate__fadeOut" }),
    activePath: z
      .string()
      .max(255)
      .refine(
        isSafeInternalPath,
        "Active path must be an internal path starting with /",
      )
      .optional()
      .openapi({
        description: "隐藏菜单时高亮的侧边栏站内路径",
        example: "/system/menu/index",
      }),
    auths: z
      .string()
      .max(255)
      .optional()
      .openapi({ description: "按钮权限标识", example: "system-menu:edit" }),
    keepAlive: optionalBinaryFlag(binaryFlagDescription("是否缓存页面状态"), 1),
    hiddenTag: optionalBinaryFlag(binaryFlagDescription("是否在标签栏隐藏"), 0),
    fixedTag: optionalBinaryFlag(binaryFlagDescription("是否固定在标签栏"), 0),
    showLink: optionalBinaryFlag(binaryFlagDescription("是否在侧边栏显示"), 1),
    showParent: optionalBinaryFlag(
      binaryFlagDescription("单子项时是否始终显示父级"),
      0,
    ),
    status: optionalBinaryFlag(MENU_STATUS_DESC, 1),
  })
  .openapi({ description: "新增菜单或按钮请求体" });

export const UpdateMenuBodySchema = CreateMenuBodySchema.omit({
  menuType: true,
})
  .partial()
  .extend({
    menuType: z.coerce
      .number()
      .int()
      .min(0)
      .max(1)
      .optional()
      .openapi({ type: "integer", description: MENU_TYPE_DESC, example: 0 }),
  })
  .openapi({ description: "局部更新菜单或按钮请求体" });

export const ReorderMenusBodySchema = z
  .object({
    parentId: z.coerce
      .number()
      .int()
      .min(0)
      .openapi({
        type: "integer",
        description: "所属父级菜单 ID（0 表示顶级菜单）",
        example: 5,
      }),
    orderedIds: z
      .array(z.number().int().positive())
      .min(1)
      .max(MAX_REORDER_MENU_IDS)
      .refine(
        (ids) => new Set(ids).size === ids.length,
        "Menu IDs must not contain duplicates",
      )
      .openapi({
        description: `按目标展示顺序排列的同级菜单 ID 列表（仅含 menuType=0，最多 ${MAX_REORDER_MENU_IDS} 条）`,
        example: [8, 6, 7, 14],
      }),
  })
  .openapi({ description: "同级菜单排序请求体" });

export const MenuItemSchema = z
  .object({
    id: z
      .number()
      .int()
      .positive()
      .openapi({ description: "菜单 ID", example: 8 }),
    parentId: z
      .number()
      .int()
      .min(0)
      .openapi({ description: "上级菜单 ID（0 表示顶级）", example: 5 }),
    menuType: z
      .number()
      .int()
      .openapi({ description: MENU_TYPE_DESC, example: 0 }),
    title: z.string().openapi({
      description: "菜单标题或多语言 Key",
      example: "menus.pureSystemMenu",
    }),
    name: z.string().openapi({ description: "唯一路由名称", example: "SystemMenu" }),
    path: z
      .string()
      .openapi({ description: "前端路由路径", example: "/system/menu/index" }),
    component: z.string().openapi({
      description: "前端组件路径",
      example: "views/system/menu/index.vue",
    }),
    rank: z
      .number()
      .int()
      .nullable()
      .openapi({ description: "显示排序号", example: 3 }),
    redirect: z.string().openapi({ description: "重定向路径", example: "" }),
    icon: z.string().openapi({ description: "菜单图标标识", example: "ep/menu" }),
    extraIcon: z.string().openapi({ description: "附加图标标识", example: "" }),
    enterTransition: z
      .string()
      .openapi({ description: "进场动画名称", example: "" }),
    leaveTransition: z
      .string()
      .openapi({ description: "离场动画名称", example: "" }),
    activePath: z
      .string()
      .openapi({ description: "高亮侧边栏路径", example: "" }),
    auths: z.string().openapi({ description: "按钮权限标识", example: "" }),
    keepAlive: z
      .boolean()
      .openapi({ description: "是否缓存页面状态", example: false }),
    hiddenTag: z
      .boolean()
      .openapi({ description: "是否在标签栏隐藏", example: false }),
    fixedTag: z
      .boolean()
      .openapi({ description: "是否固定在标签栏", example: false }),
    showLink: z
      .boolean()
      .openapi({ description: "是否在侧边栏显示", example: true }),
    showParent: z
      .boolean()
      .openapi({ description: "是否始终显示父级菜单", example: false }),
    status: z
      .number()
      .int()
      .openapi({ description: MENU_STATUS_DESC, example: 1 }),
  })
  .openapi({ description: "菜单或按钮完整定义" });

export const RoleMenuOptionSchema = z
  .object({
    id: z
      .number()
      .int()
      .positive()
      .openapi({ description: "菜单或按钮 ID", example: 8 }),
    parentId: z
      .number()
      .int()
      .min(0)
      .openapi({ description: "上级菜单 ID", example: 5 }),
    menuType: z
      .number()
      .int()
      .openapi({ description: MENU_TYPE_DESC, example: 0 }),
    title: z.string().openapi({
      description: "菜单标题或多语言 Key",
      example: "menus.pureSystemMenu",
    }),
    path: z
      .string()
      .openapi({ description: "前端路由路径", example: "/system/menu/index" }),
    component: z.string().openapi({
      description: "前端组件路径",
      example: "views/system/menu/index.vue",
    }),
    showLink: z
      .boolean()
      .openapi({ description: "是否在侧边栏可见", example: true }),
    status: z
      .number()
      .int()
      .openapi({ description: MENU_STATUS_DESC, example: 1 }),
    assignable: z.boolean().openapi({
      description: "当前操作人是否有权分配该菜单节点",
      example: true,
    }),
  })
  .openapi({ description: "角色授权菜单树节点" });

export const AsyncRouteItemSchema = z
  .object({
    path: z.string().openapi({ description: "前端路由路径", example: "/system" }),
    name: z
      .string()
      .optional()
      .openapi({ description: "路由名称", example: "System" }),
    component: z
      .string()
      .optional()
      .openapi({ description: "前端组件路径", example: "views/system/user/index.vue" }),
    redirect: z
      .string()
      .optional()
      .openapi({ description: "默认重定向路径", example: "/system/user/index" }),
    meta: z
      .object({
        icon: z
          .string()
          .optional()
          .openapi({ description: "路由图标标识", example: "ri/settings-3-line" }),
        title: z.string().openapi({
          description: "路由标题或多语言 Key",
          example: "menus.pureSysManagement",
        }),
        rank: z
          .number()
          .int()
          .optional()
          .openapi({ description: "顶层或同级展示顺序", example: 1 }),
        showLink: z
          .boolean()
          .openapi({ description: "是否在导航侧边栏显示", example: true }),
        keepAlive: z
          .boolean()
          .openapi({ description: "是否启用路由缓存", example: false }),
        hiddenTag: z
          .boolean()
          .openapi({ description: "是否隐藏标签页", example: false }),
        fixedTag: z
          .boolean()
          .openapi({ description: "是否固定标签页", example: false }),
        auths: z.array(z.string()).optional().openapi({
          description: "页面按钮权限列表",
          example: ["system-user:add"],
        }),
      })
      .openapi({ description: "前端路由元信息" }),
    children: z
      .array(z.record(z.unknown()))
      .optional()
      .openapi({ description: "嵌套子路由列表" }),
  })
  .openapi({ description: "动态路由节点" });

export const AsyncRoutesDataSchema = z
  .object({
    routes: z
      .array(AsyncRouteItemSchema)
      .openapi({ description: "当前用户可访问的动态路由树" }),
    forbiddenPaths: z.array(z.string()).openapi({
      description: "当前用户无权访问的已启用页面路径（用于原地展示 403）",
      example: ["/system/menu/index"],
    }),
    role: z
      .string()
      .openapi({ description: "当前生效的唯一角色编码", example: "admin" }),
    permissions: z.array(z.string()).openapi({
      description: "当前按钮权限标识列表",
      example: ["*:*:*"],
    }),
    apiPermissions: z.array(z.string()).openapi({
      description: "当前服务端接口权限编码列表",
      example: ["*"],
    }),
    homePath: z
      .string()
      .openapi({ description: "解析后的角色默认首页路径", example: "/welcome" }),
  })
  .openapi({ description: "动态路由与最新权限快照" });

export const ListMenusResponseSchema = createDataResponseSchema(
  z.array(MenuItemSchema),
);
export const ListMenuOptionsResponseSchema = createDataResponseSchema(
  z.array(RoleMenuOptionSchema),
);
export const MenuDetailResponseSchema = createDataResponseSchema(MenuItemSchema);
export const CreateMenuResponseSchema = createDataResponseSchema(IdDataSchema);
export const AsyncRoutesResponseSchema = createDataResponseSchema(
  AsyncRoutesDataSchema,
);
