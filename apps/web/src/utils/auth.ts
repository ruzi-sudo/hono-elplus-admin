import Cookies from "js-cookie";
import { useUserStoreHook } from "@/store/modules/user";
import { storageLocal, isString, isIncludeAllChildren } from "@pureadmin/utils";
import { getAsyncRoutesCacheKey } from "@/router/async-route-cache";
import { responsiveStorageNameSpace } from "@/config";

export interface DataInfo<T> {
  /** token */
  accessToken: string;
  /** `accessToken`的过期时间（时间戳） */
  expires: T;
  /** 可选刷新令牌（浏览器环境改由后端 HttpOnly Cookie 托管，不落入前端可读写存储） */
  refreshToken?: string;
  /** 用户名 */
  username?: string;
  /** 昵称 */
  nickname?: string;
  /** 当前登录用户的角色标识 */
  role?: string;
  /** 当前登录用户的按钮级别权限 */
  permissions?: Array<string>;
  /** 当前登录用户的接口级别权限 */
  apiPermissions?: Array<string>;
  /** 当前登录用户的角色默认首页路径 */
  homePath?: string;
}

export const userKey = "user-info";
export const TokenKey = "authorized-token";
const LEGACY_SEARCH_HISTORY_KEY = "menu-search-history";
const LEGACY_SEARCH_COLLECT_KEY = "menu-search-collect";

export function getSearchStorageKeys(username?: string) {
  const scope = username?.trim() ? encodeURIComponent(username.trim()) : "";
  return {
    historyKey: scope
      ? `${LEGACY_SEARCH_HISTORY_KEY}:${scope}`
      : LEGACY_SEARCH_HISTORY_KEY,
    collectKey: scope
      ? `${LEGACY_SEARCH_COLLECT_KEY}:${scope}`
      : LEGACY_SEARCH_COLLECT_KEY,
  };
}

function clearAccountScopedStorage(username?: string) {
  if (username) {
    storageLocal().removeItem(getAsyncRoutesCacheKey(username));
    const { historyKey, collectKey } = getSearchStorageKeys(username);
    storageLocal().removeItem(historyKey);
    storageLocal().removeItem(collectKey);
  }
  storageLocal().removeItem(LEGACY_SEARCH_HISTORY_KEY);
  storageLocal().removeItem(LEGACY_SEARCH_COLLECT_KEY);
  storageLocal().removeItem(`${responsiveStorageNameSpace()}tags`);
}

/**
 * 通过`multiple-tabs`是否在`cookie`中，判断用户是否已经登录系统，
 * 从而支持多标签页打开已经登录的系统后无需再登录。
 * 浏览器完全关闭后`multiple-tabs`将自动从`cookie`中销毁，
 * 再次打开浏览器需要重新登录系统
 * */
export const multipleTabsKey = "multiple-tabs";

/** 获取`token` */
export function getToken(): DataInfo<number> {
  // 此处与`TokenKey`相同，此写法解决初始化时`Cookies`中不存在`TokenKey`报错
  return Cookies.get(TokenKey)
    ? JSON.parse(Cookies.get(TokenKey))
    : storageLocal().getItem(userKey);
}

/** 安全读取 Cookie 中残留的 `accessToken`（不回退到 localStorage） */
export function getCookieAccessToken(): string {
  const raw = Cookies.get(TokenKey);
  if (!raw) return "";
  try {
    const parsed = JSON.parse(raw) as Partial<DataInfo<number>>;
    return typeof parsed?.accessToken === "string"
      ? parsed.accessToken.trim()
      : "";
  } catch {
    return "";
  }
}

/** 浏览器重开或本地状态失效时，静默通知后端注销残留旧会话，避免在在线用户表留下僵尸记录 */
export function revokeStaleAccessToken(accessToken?: string): void {
  const token = accessToken?.trim();
  if (!token || typeof fetch !== "function") return;
  void fetch("/api/v1/auth/sessions/current", {
    method: "DELETE",
    headers: {
      Authorization: formatToken(token),
      "X-Requested-With": "XMLHttpRequest",
    },
    credentials: "omit",
    keepalive: true,
  }).catch(() => {});
}

/**
 * 同步后端返回的最新角色、按钮权限、接口权限和默认首页，
 * 避免后台修改权限后前端长期保留陈旧状态。
 */
export function syncUserAuthState(data: {
  username?: string;
  nickname?: string;
  role?: string;
  permissions?: Array<string>;
  apiPermissions?: Array<string>;
  homePath?: string;
}) {
  const storedUser = storageLocal().getItem<DataInfo<number>>(userKey);
  const username = data.username ?? storedUser?.username ?? "";
  const nickname = data.nickname ?? storedUser?.nickname ?? "";
  const role =
    typeof data.role === "string" ? data.role : (storedUser?.role ?? "");
  const permissions = Array.isArray(data.permissions)
    ? data.permissions
    : (storedUser?.permissions ?? []);
  const apiPermissions = Array.isArray(data.apiPermissions)
    ? data.apiPermissions
    : (storedUser?.apiPermissions ?? []);
  const homePath =
    typeof data.homePath === "string"
      ? data.homePath
      : (storedUser?.homePath ?? "");

  useUserStoreHook().SET_USERNAME(username);
  useUserStoreHook().SET_NICKNAME(nickname);
  useUserStoreHook().SET_ROLE(role);
  useUserStoreHook().SET_PERMS(permissions);
  useUserStoreHook().SET_API_PERMS(apiPermissions);
  useUserStoreHook().SET_HOME_PATH(homePath);

  if (storedUser) {
    storageLocal().setItem(userKey, {
      expires: storedUser.expires,
      username,
      nickname,
      role,
      permissions,
      apiPermissions,
      homePath,
    });
  }
}

/**
 * @description 设置`accessToken`与基础用户状态；`refreshToken`由后端 `HttpOnly` Cookie 托管，
 * 不写入 JS 可读 Cookie 或 `localStorage`，降低 XSS 凭据窃取风险。
 */
export function setToken(data: DataInfo<Date | string>) {
  const { accessToken } = data;
  const { isRemembered, loginDay } = useUserStoreHook();
  const expires = new Date(data.expires).getTime();
  const cookieString = JSON.stringify({ accessToken, expires });
  const baseCookieOptions: Cookies.CookieAttributes = {
    sameSite: "lax",
    secure:
      typeof window !== "undefined" && window.location?.protocol === "https:",
  };

  expires > 0
    ? Cookies.set(TokenKey, cookieString, {
        ...baseCookieOptions,
        expires: (expires - Date.now()) / 86400000,
      })
    : Cookies.set(TokenKey, cookieString, baseCookieOptions);

  Cookies.set(
    multipleTabsKey,
    "true",
    isRemembered
      ? {
          ...baseCookieOptions,
          expires: loginDay,
        }
      : baseCookieOptions,
  );

  function setUserKey({
    username,
    nickname,
    role,
    permissions,
    apiPermissions,
    homePath,
  }) {
    const previousUser = storageLocal().getItem<DataInfo<number>>(userKey);
    if (previousUser?.username && previousUser.username !== username) {
      clearAccountScopedStorage(previousUser.username);
    }
    useUserStoreHook().SET_USERNAME(username);
    useUserStoreHook().SET_NICKNAME(nickname);
    useUserStoreHook().SET_ROLE(role);
    useUserStoreHook().SET_PERMS(permissions);
    useUserStoreHook().SET_API_PERMS(apiPermissions);
    useUserStoreHook().SET_HOME_PATH(homePath);
    storageLocal().setItem(userKey, {
      expires,
      username,
      nickname,
      role,
      permissions,
      apiPermissions,
      homePath,
    });
  }

  if (data.username && typeof data.role === "string") {
    const { username, role } = data;
    setUserKey({
      username,
      nickname: data?.nickname ?? "",
      role,
      permissions: data?.permissions ?? [],
      apiPermissions: data?.apiPermissions ?? [],
      homePath: data?.homePath ?? "",
    });
  } else {
    const storedUser = storageLocal().getItem<DataInfo<number>>(userKey);
    const username = storedUser?.username ?? "";
    const nickname = storedUser?.nickname ?? "";
    const role = storedUser?.role ?? "";
    const permissions = storedUser?.permissions ?? [];
    const apiPermissions = storedUser?.apiPermissions ?? [];
    const homePath = data?.homePath ?? storedUser?.homePath ?? "";
    setUserKey({
      username,
      nickname,
      role,
      permissions,
      apiPermissions,
      homePath,
    });
  }
}

/** 删除`token`以及key值为`user-info`的localStorage信息 */
export function removeToken() {
  const currentUser = storageLocal().getItem<DataInfo<number>>(userKey);
  clearAccountScopedStorage(currentUser?.username);
  Cookies.remove(TokenKey);
  Cookies.remove(multipleTabsKey);
  storageLocal().removeItem(userKey);
}

/** 格式化token（jwt格式） */
export const formatToken = (token: string): string => {
  return "Bearer " + token;
};

/** 是否有按钮级别的权限（根据登录接口返回的`permissions`字段进行判断）*/
export const hasPerms = (value: string | Array<string>): boolean => {
  if (!value) return false;
  const allPerms = "*:*:*";
  const { permissions } = useUserStoreHook();
  if (!permissions) return false;
  if (permissions.length === 1 && permissions[0] === allPerms) return true;
  const isAuths = isString(value)
    ? permissions.includes(value)
    : isIncludeAllChildren(value, permissions);
  return isAuths ? true : false;
};

/** 是否拥有任意一个按钮权限 */
export const hasAnyPerms = (values: Array<string>): boolean => {
  return values.some((value) => hasPerms(value));
};

/** 是否有接口级别权限（支持超级管理员 `*` 通配） */
export const hasApiPerms = (value: string | Array<string>): boolean => {
  if (!value) return false;
  const { apiPermissions, role } = useUserStoreHook();
  if (role === "admin") return true;
  if (!apiPermissions || apiPermissions.length === 0) return false;
  if (apiPermissions.includes("*")) return true;
  return isString(value)
    ? apiPermissions.includes(value)
    : isIncludeAllChildren(value, apiPermissions);
};
