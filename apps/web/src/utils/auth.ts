import Cookies from "js-cookie";
import { useUserStoreHook } from "@/store/modules/user";
import { storageLocal, isString, isIncludeAllChildren } from "@pureadmin/utils";
import { getAsyncRoutesCacheKey } from "@/router/async-route-cache";
import { parseStoredToken, parseStoredUser } from "./session-schema";

export interface DataInfo<T> {
  /** token */
  accessToken: string;
  /** `accessToken`的过期时间（时间戳） */
  expires: T;
  /** 用于调用刷新accessToken的接口时所需的token */
  refreshToken: string;
  /** 用户名 */
  username?: string;
  /** 昵称 */
  nickname?: string;
  /** 当前登录用户的角色 */
  roles?: Array<string>;
  /** 当前登录用户的按钮级别权限 */
  permissions?: Array<string>;
  /** 当前登录用户的接口级别权限 */
  apiPermissions?: Array<string>;
  /** 当前登录用户的角色默认首页路径 */
  homePath?: string;
}

export const userKey = "user-info";
export const TokenKey = "authorized-token";
/**
 * 通过`multiple-tabs`是否在`cookie`中，判断用户是否已经登录系统，
 * 从而支持多标签页打开已经登录的系统后无需再登录。
 * 浏览器完全关闭后`multiple-tabs`将自动从`cookie`中销毁，
 * 再次打开浏览器需要重新登录系统
 * */
export const multipleTabsKey = "multiple-tabs";

/** Parse supported expiration values without treating malformed dates as valid sessions. */
export function parseExpiration(value: unknown): number {
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  if (typeof value !== "string" || value.trim() === "") return 0;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : 0;
}

/** 获取`token` */
export function getToken(): DataInfo<number> | undefined {
  const cookie = Cookies.get(TokenKey);
  if (cookie !== undefined) return parseStoredToken(cookie);
  const user = getStoredUser();
  // user-info deliberately stores only the refresh credential, not the access token.
  return user
    ? { ...user, accessToken: "", refreshToken: user.refreshToken, expires: 0 }
    : undefined;
}

/** Read and validate identity metadata at the browser storage boundary. */
export function getStoredUser() {
  try {
    return parseStoredUser(storageLocal().getItem<unknown>(userKey));
  } catch {
    return undefined;
  }
}

/**
 * @description 设置`token`以及一些必要信息并采用无感刷新`token`方案
 * 无感刷新：后端返回`accessToken`（访问接口使用的`token`）、`refreshToken`（用于调用刷新`accessToken`的接口时所需的`token`，`refreshToken`的过期时间（比如30天）应大于`accessToken`的过期时间（比如2小时））、`expires`（`accessToken`的过期时间）
 * 将`accessToken`、`expires`、`refreshToken`这三条信息放在key值为authorized-token的cookie里（过期自动销毁）
 * 将`username`、`nickname`、`roles`、`permissions`、`apiPermissions`、`refreshToken`、`expires`信息放在key值为`user-info`的localStorage里（利用`multipleTabsKey`当浏览器完全关闭后自动销毁）
 */
export function setToken(data: DataInfo<Date | string>) {
  let expires = 0;
  const { accessToken, refreshToken } = data;
  const { isRemembered, loginDay } = useUserStoreHook();
  expires = parseExpiration(data.expires);
  const cookieString = JSON.stringify({ accessToken, expires, refreshToken });

  if (expires > 0) {
    Cookies.set(TokenKey, cookieString, {
      expires: (expires - Date.now()) / 86400000
    });
  } else {
    Cookies.set(TokenKey, cookieString);
  }

  Cookies.set(
    multipleTabsKey,
    "true",
    isRemembered
      ? {
          expires: loginDay
        }
      : {}
  );

  function setUserKey({ username, nickname, roles, permissions, apiPermissions, homePath }) {
    const previousUser = getStoredUser();
    if (previousUser?.username && previousUser.username !== username) {
      storageLocal().removeItem(getAsyncRoutesCacheKey(previousUser.username));
    }
    useUserStoreHook().SET_USERNAME(username);
    useUserStoreHook().SET_NICKNAME(nickname);
    useUserStoreHook().SET_ROLES(roles);
    useUserStoreHook().SET_PERMS(permissions);
    useUserStoreHook().SET_API_PERMS(apiPermissions);
    useUserStoreHook().SET_HOME_PATH(homePath);
    storageLocal().setItem(userKey, {
      refreshToken,
      expires,
      username,
      nickname,
      roles,
      permissions,
      apiPermissions,
      homePath
    });
  }

  if (data.username && data.roles) {
    const { username, roles } = data;
    setUserKey({
      username,
      nickname: data?.nickname ?? "",
      roles,
      permissions: data?.permissions ?? [],
      apiPermissions: data?.apiPermissions ?? [],
      homePath: data?.homePath ?? ""
    });
  } else {
    const storedUser = getStoredUser();
    const username = storedUser?.username ?? "";
    const nickname = storedUser?.nickname ?? "";
    const roles = storedUser?.roles ?? [];
    const permissions = storedUser?.permissions ?? [];
    const apiPermissions = storedUser?.apiPermissions ?? [];
    const homePath = data?.homePath ?? storedUser?.homePath ?? "";
    setUserKey({
      username,
      nickname,
      roles,
      permissions,
      apiPermissions,
      homePath
    });
  }
}

/** 删除`token`以及key值为`user-info`的localStorage信息 */
export function removeToken() {
  const currentUser = getStoredUser();
  if (currentUser?.username) {
    storageLocal().removeItem(getAsyncRoutesCacheKey(currentUser.username));
  }
  Cookies.remove(TokenKey);
  Cookies.remove(multipleTabsKey);
  storageLocal().removeItem(userKey);
}

/** Remove stale identity and route state after another tab changes the session. */
export function clearSessionState() {
  useUserStoreHook().clearLoginState(false, false);
}

if (typeof window !== "undefined") {
  window.addEventListener("storage", event => {
    if (event.key === userKey) {
      const previousUsername = parseStoredUser(event.oldValue)?.username;
      const nextUsername = parseStoredUser(event.newValue)?.username;
      if (!nextUsername || previousUsername !== nextUsername) {
        clearSessionState();
      }
    }
  });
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
  return Boolean(isAuths);
};

/** 是否拥有任意一个按钮权限 */
export const hasAnyPerms = (values: Array<string>): boolean => {
  return values.some(value => hasPerms(value));
};
