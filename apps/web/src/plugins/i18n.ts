// 多组件库的国际化和本地项目国际化兼容
import { type I18n, createI18n } from "vue-i18n";
import type { App, WritableComputedRef } from "vue";
import { responsiveStorageNameSpace } from "@/config";
import { storageLocal } from "@pureadmin/utils";

// element-plus国际化
import enLocale from "element-plus/es/locale/lang/en";
import zhLocale from "element-plus/es/locale/lang/zh-cn";
import zhTwLocale from "element-plus/es/locale/lang/zh-tw";

const siphonI18n = (function () {
  // 仅初始化一次国际化配置
  const cache = Object.fromEntries(
    Object.entries(
      import.meta.glob("../../locales/*.{yaml,yml}", { eager: true }),
    ).map(([key, value]: any) => {
      const matched = key.match(/([A-Za-z0-9-_]+)\./i)[1];
      return [matched, value.default];
    }),
  );
  return (prefix = "zh-CN") => {
    return cache[prefix];
  };
})();

export const localesConfigs = {
  zh: {
    ...siphonI18n("zh-CN"),
    ...zhLocale,
  },
  "zh-TW": {
    ...siphonI18n("zh-TW"),
    ...zhTwLocale,
  },
  en: {
    ...siphonI18n("en"),
    ...enLocale,
  },
};

/** 兼容历史库中直接存储中文标题的菜单与按钮项 */
const LEGACY_MENU_TITLE_KEYS: Record<string, string> = {
  首页: "menus.pureHome",
  系统管理: "menus.pureSysManagement",
  用户管理: "menus.pureUser",
  角色管理: "menus.pureRole",
  菜单管理: "menus.pureSystemMenu",
  接口权限管理: "menus.pureApiPermission",
  系统监控: "menus.pureSysMonitor",
  在线用户: "menus.pureOnlineUser",
  登录日志: "menus.pureLoginLog",
  系统日志: "menus.pureSystemLog",
  查看详情: "menus.btnViewDetail",
  新增用户: "menus.btnAddUser",
  批量删除: "menus.btnBatchDelete",
  修改: "menus.btnEdit",
  删除: "menus.btnDelete",
  重置密码: "menus.btnResetPassword",
  重置2FA: "menus.btnResetTwoFactor",
  分配角色: "menus.btnAssignRole",
  新增角色: "menus.btnAddRole",
  权限: "menus.btnPermission",
  保存权限配置: "menus.btnSavePermission",
  新增菜单: "menus.btnAddMenu",
  新增子菜单: "menus.btnAddChildMenu",
  强退: "menus.btnForceLogout",
  清空日志: "menus.btnClearLogs",
  详情: "menus.btnDetail",
  新增接口: "menus.btnAddApi",
  保存授权: "menus.btnSaveGrants",
};

/**
 * 国际化转换工具函数（自动读取根目录locales文件夹下文件进行国际化匹配）
 * @param message message
 * @returns 转化后的message
 */
export function transformI18n(
  message: any = "",
  named?: Record<string, unknown>,
) {
  if (!message) {
    return "";
  }

  // 处理存储动态路由的title,格式 {zh:"",en:""}
  if (typeof message === "object") {
    const locale: string | WritableComputedRef<string> | any =
      i18n.global.locale;
    return message[locale?.value];
  }

  const resolvedKey =
    typeof message === "string"
      ? (LEGACY_MENU_TITLE_KEYS[message] ?? message)
      : message;

  if (
    i18n.global.te(resolvedKey, "zh") ||
    i18n.global.te(resolvedKey, "zh-TW") ||
    i18n.global.te(resolvedKey, "en")
  ) {
    return named
      ? (i18n.global.t as any)(resolvedKey, named)
      : (i18n.global.t as any)(resolvedKey);
  }
  return message;
}

/** 此函数只是配合i18n Ally插件来进行国际化智能提示，并无实际意义（只对提示起作用），如果不需要国际化可删除 */
export const $t = (key: string) => key;

export const i18n: I18n = createI18n({
  legacy: false,
  locale:
    storageLocal().getItem<StorageConfigs>(
      `${responsiveStorageNameSpace()}locale`,
    )?.locale ?? "zh",
  fallbackLocale: "en",
  messages: localesConfigs,
});

export function useI18n(app: App) {
  app.use(i18n);
}
