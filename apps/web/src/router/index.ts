import Cookies from "js-cookie";
import { getConfig } from "@/config";
import NProgress from "@/utils/progress";
import { transformI18n } from "@/plugins/i18n";
import { buildHierarchyTree } from "@/utils/tree";
import remainingRouter from "./modules/remaining";
import { useMultiTagsStoreHook } from "@/store/modules/multiTags";
import { usePermissionStoreHook } from "@/store/modules/permission";
import { useUserStoreHook } from "@/store/modules/user";
import {
  isUrl,
  openLink,
  cloneDeep,
  isAllEmpty,
  storageLocal,
} from "@pureadmin/utils";
import {
  ascending,
  initRouter,
  getHistoryMode,
  findRouteByPath,
  getRoleHomeMenu,
  handleAliveRoute,
  isRoutesInitialized,
  formatTwoStageRoutes,
  resetRoutesInitialized,
  formatFlatteningRoutes,
} from "./utils";
import {
  type Router,
  type RouteRecordRaw,
  type RouteComponent,
  createRouter,
} from "vue-router";
import {
  type DataInfo,
  userKey,
  hasApiPerms,
  removeToken,
  multipleTabsKey,
  getCookieAccessToken,
  revokeStaleAccessToken,
} from "@/utils/auth";

/** 自动导入全部静态路由，无需再手动引入！匹配 src/router/modules 目录（任何嵌套级别）中具有 .ts 扩展名的所有文件，除了 remaining.ts 文件
 * 如何匹配所有文件请看：https://github.com/mrmlnc/fast-glob#basic-syntax
 * 如何排除文件请看：https://cn.vitejs.dev/guide/features.html#negative-patterns
 */
const modules: Record<string, any> = import.meta.glob(
  ["./modules/**/*.ts", "!./modules/**/remaining.ts"],
  {
    eager: true,
  },
);

/** 原始静态路由（未做任何处理） */
const routes = [];

Object.keys(modules).forEach((key) => {
  routes.push(modules[key].default);
});

/** 导出处理后的静态路由（三级及以上的路由全部拍成二级） */
export const constantRoutes: Array<RouteRecordRaw> = formatTwoStageRoutes(
  formatFlatteningRoutes(buildHierarchyTree(ascending(routes.flat(Infinity)))),
);

/** 初始的静态路由，用于退出登录时重置路由 */
const initConstantRoutes: Array<RouteRecordRaw> = cloneDeep(constantRoutes);

/** 用于渲染菜单，保持原始层级 */
export const constantMenus: Array<RouteComponent> = ascending(
  routes.flat(Infinity),
).concat(...remainingRouter);

/** 不参与菜单的路由 */
export const remainingPaths = Object.keys(remainingRouter).map((v) => {
  return remainingRouter[v].path;
});

/** 创建路由实例 */
export const router: Router = createRouter({
  history: getHistoryMode(
    import.meta.env.VITE_ROUTER_HISTORY,
    import.meta.env.BASE_URL,
  ),
  routes: constantRoutes.concat(...(remainingRouter as any)),
  strict: true,
  scrollBehavior(to, from, savedPosition) {
    return new Promise((resolve) => {
      if (savedPosition) {
        return savedPosition;
      } else {
        if (from.meta.saveSrollTop) {
          const top: number =
            document.documentElement.scrollTop || document.body.scrollTop;
          resolve({ left: 0, top });
        }
      }
    });
  },
});

/** 记录已经加载的页面路径 */
const loadedPaths = new Set<string>();

/** 重置已加载页面记录 */
export function resetLoadedPaths() {
  loadedPaths.clear();
}

/** 重置路由 */
export function resetRouter() {
  router.clearRoutes();
  for (const route of initConstantRoutes.concat(...(remainingRouter as any))) {
    router.addRoute(route);
  }
  router.options.routes = formatTwoStageRoutes(
    formatFlatteningRoutes(
      buildHierarchyTree(ascending(routes.flat(Infinity))),
    ),
  );
  usePermissionStoreHook().clearAllCachePage();
  resetRoutesInitialized();
  resetLoadedPaths();
}

/** 路由白名单 */
const whiteList = ["/login"];

const { VITE_HIDE_HOME } = import.meta.env;

router.beforeEach(async (to: ToRouteType, _from) => {
  to.meta.loaded = loadedPaths.has(to.path);

  if (!to.meta.loaded) {
    NProgress.start();
  }

  const userInfo = storageLocal().getItem<DataInfo<number>>(userKey);
  const isLoggedIn = Boolean(Cookies.get(multipleTabsKey) && userInfo);

  if (!isLoggedIn) {
    const staleAccessToken = getCookieAccessToken();
    if (staleAccessToken) {
      revokeStaleAccessToken(staleAccessToken);
    }
    if (whiteList.includes(to.path)) {
      if (staleAccessToken) {
        removeToken();
      }
      return true;
    }
    removeToken();
    return { path: "/login" };
  }

  let justInitialized = false;
  if (!isRoutesInitialized()) {
    try {
      await initRouter();
      justInitialized = true;
    } catch {
      removeToken();
      return { path: "/login" };
    }
  }

  if (whiteList.includes(to.path)) {
    if (_from?.name) {
      return _from.fullPath;
    }
    const homeMenu = getRoleHomeMenu(undefined, true);
    const homeTarget =
      homeMenu?.path && homeMenu.path !== "/" ? homeMenu.path : "/error/403";
    return { path: homeTarget, replace: true };
  }

  if (to.path === "/") {
    const homeMenu = getRoleHomeMenu(undefined, true);
    const homeTarget =
      homeMenu?.path && homeMenu.path !== "/" ? homeMenu.path : "/error/403";
    return { path: homeTarget, replace: true };
  }

  if (justInitialized) {
    if (!useMultiTagsStoreHook().getMultiTagsCache) {
      const { path } = to;
      const route = findRouteByPath(path, router.options.routes[0].children);
      getRoleHomeMenu(undefined, true);
      // query、params模式路由传参数的标签页不在此处处理
      if (route && route.meta?.title) {
        if (isAllEmpty(route.parentId) && route.meta?.backstage) {
          // 此处为动态顶级路由（目录），使用第一个子路由作为标签
          if (route.children && route.children.length > 0) {
            const { path, name, meta } = route.children[0];
            useMultiTagsStoreHook().handleTags("push", {
              path,
              name,
              meta,
            });
          } else {
            const { path, name, meta } = route;
            useMultiTagsStoreHook().handleTags("push", {
              path,
              name,
              meta,
            });
          }
        } else {
          const { path, name, meta } = route;
          useMultiTagsStoreHook().handleTags("push", {
            path,
            name,
            meta,
          });
        }
      }
    }
    if (isAllEmpty(to.name)) {
      return { path: to.fullPath, replace: true };
    }
  }

  if (to.meta?.keepAlive) {
    handleAliveRoute(to, "add");
    // 页面整体刷新和点击标签页刷新
    if (_from.name === undefined || _from.name === "Redirect") {
      handleAliveRoute(to);
    }
  }

  const externalLink = isUrl(to?.name as string);
  if (!externalLink) {
    to.matched.some((item) => {
      if (!item.meta.title) return "";
      const Title = getConfig().Title;
      if (Title)
        document.title = `${transformI18n(item.meta.title)} | ${Title}`;
      else document.title = transformI18n(item.meta.title);
    });
  }

  // 个人中心需要具备 api:mine:get 权限
  if (to.path === "/account-settings" && !hasApiPerms("api:mine:get")) {
    return { path: "/error/403" };
  }
  // 无权限跳转403页面
  const currentRole = useUserStoreHook().role || userInfo?.role || "";
  if (
    to.meta?.roles &&
    (!currentRole || !to.meta.roles.includes(currentRole))
  ) {
    return { path: "/error/403" };
  }
  // 开启隐藏首页后在浏览器地址栏手动输入首页welcome路由则跳转到404页面
  if (VITE_HIDE_HOME === "true" && to.fullPath === "/welcome") {
    return { path: "/error/404" };
  }
  if (_from?.name && externalLink) {
    openLink(to?.name as string);
    NProgress.done();
    return false;
  }
  return true;
});

router.afterEach((to) => {
  loadedPaths.add(to.path);
  NProgress.done();
});

export default router;
