import { storeToRefs } from "pinia";
import { getConfig } from "@/config";
import { useRouter } from "vue-router";
import { emitter } from "@/utils/mitt";
import { getRoleHomeMenu } from "@/router/utils";
import { useFullscreen } from "@vueuse/core";
import type { routeMetaType } from "../types";
import { transformI18n } from "@/plugins/i18n";
import { router, remainingPaths } from "@/router";
import { computed, type CSSProperties } from "vue";
import { useAppStoreHook } from "@/store/modules/app";
import { useUserStoreHook } from "@/store/modules/user";
import { useGlobal, isAllEmpty } from "@pureadmin/utils";
import { useEpThemeStoreHook } from "@/store/modules/epTheme";
import { usePermissionStoreHook } from "@/store/modules/permission";
import ExitFullscreen from "~icons/ri/fullscreen-exit-fill";
import Fullscreen from "~icons/ri/fullscreen-fill";

const errorInfo = "The current routing configuration is incorrect, please check the configuration";

/** 根据路由元信息更新页面标题。 */
function changeTitle(meta: routeMetaType) {
  const Title = getConfig().Title;
  if (Title) document.title = `${transformI18n(meta.title)} | ${Title}`;
  else document.title = transformI18n(meta.title);
}

/** 退出当前用户会话。 */
function logout() {
  useUserStoreHook().logOut();
}

/** 返回角色首页，未配置时进入根路由。 */
function backTopMenu() {
  router.push(getRoleHomeMenu()?.path ?? "/");
}

/** 打开布局设置面板。 */
function onPanel() {
  emitter.emit("openPanel");
}

/** 前往账号设置页面。 */
function toAccountSettings() {
  router.push({ name: "AccountSettings" });
}

/** 通知菜单组件重新计算尺寸。 */
function handleResize(menuRef) {
  menuRef?.handleResize();
}

/** 解析首个子路由路径，缺少子路由时保留错误提示。 */
function resolvePath(route) {
  if (!route.children) return console.error(errorInfo);
  const httpReg = /^http(s?):\/\//;
  const routeChildPath = route.children[0]?.path;
  if (httpReg.test(routeChildPath)) {
    return route.path + "/" + routeChildPath;
  } else {
    return routeChildPath;
  }
}

/** 判断路径是否参与菜单。 */
function isRemaining(path: string) {
  return remainingPaths.includes(path);
}

/** 获取布局 Logo 地址。 */
function getLogo() {
  return new URL("/logo.svg", import.meta.url).href;
}

export function useNav() {
  const pureApp = useAppStoreHook();
  const routers = useRouter().options.routes;
  const { isFullscreen, toggle } = useFullscreen();
  const { wholeMenus } = storeToRefs(usePermissionStoreHook());
  /** 平台`layout`中所有`el-tooltip`的`effect`配置，默认`light` */
  const tooltipEffect = getConfig()?.TooltipEffect ?? "light";

  const getDivStyle = computed((): CSSProperties => {
    return {
      width: "100%",
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      overflow: "hidden"
    };
  });

  /** 使用用户名首字符作为头像 */
  const userAvatar = computed(() =>
    Array.from(useUserStoreHook()?.username?.trim() || "?")[0].toUpperCase()
  );

  /** 昵称（如果昵称为空则显示用户名） */
  const username = computed(() => {
    return isAllEmpty(useUserStoreHook()?.nickname)
      ? useUserStoreHook()?.username
      : useUserStoreHook()?.nickname;
  });

  /** 设置国际化选中后的样式 */
  const getDropdownItemStyle = computed(() => {
    return (locale, t) => {
      return {
        background: locale === t ? useEpThemeStoreHook().epThemeColor : "",
        color: locale === t ? "#f4f4f5" : "#000"
      };
    };
  });

  const getDropdownItemClass = computed(() => {
    return (locale, t) => {
      return locale === t ? "" : "dark:hover:text-primary!";
    };
  });

  const avatarsStyle = computed(() => {
    return username.value ? { marginRight: "10px" } : "";
  });

  const isCollapse = computed(() => {
    return !pureApp.getSidebarStatus;
  });

  const device = computed(() => {
    return pureApp.getDevice;
  });

  const { $storage, $config } = useGlobal<GlobalPropertiesApi>();
  const layout = computed(() => {
    return $storage?.layout?.layout;
  });

  const title = computed(() => {
    return $config.Title;
  });

  function toggleSideBar() {
    pureApp.toggleSideBar();
  }

  function menuSelect(indexPath: string) {
    if (wholeMenus.value.length === 0 || isRemaining(indexPath)) return;
    emitter.emit("changLayoutRoute", indexPath);
  }

  return {
    title,
    device,
    layout,
    logout,
    routers,
    $storage,
    isFullscreen,
    Fullscreen,
    ExitFullscreen,
    toggle,
    backTopMenu,
    onPanel,
    getDivStyle,
    changeTitle,
    toggleSideBar,
    menuSelect,
    handleResize,
    resolvePath,
    getLogo,
    isCollapse,
    pureApp,
    username,
    userAvatar,
    avatarsStyle,
    tooltipEffect,
    toAccountSettings,
    getDropdownItemStyle,
    getDropdownItemClass
  };
}
