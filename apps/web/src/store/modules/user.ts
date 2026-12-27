import { defineStore } from "pinia";
import {
  type userType,
  store,
  router,
  resetRouter,
  routerArrays,
  storageLocal,
} from "../utils";
import {
  type LoginApiResult,
  type LoginRequest,
  type RefreshTokenResult,
  type TwoFactorLoginApiResult,
  type VerifyTwoFactorLoginRequest,
  getLogin,
  isTwoFactorChallenge,
  verifyTwoFactorLogin as verifyTwoFactorLoginApi,
  refreshTokenApi,
  logoutApi,
} from "@/api/user";
import { useMultiTagsStoreHook } from "./multiTags";
import { type DataInfo, setToken, removeToken, userKey } from "@/utils/auth";

export const useUserStore = defineStore("pure-user", {
  state: (): userType => ({
    // 用户名
    username: storageLocal().getItem<DataInfo<number>>(userKey)?.username ?? "",
    // 昵称
    nickname: storageLocal().getItem<DataInfo<number>>(userKey)?.nickname ?? "",
    // 页面级别权限（单角色）
    role: storageLocal().getItem<DataInfo<number>>(userKey)?.role ?? "",
    // 按钮级别权限
    permissions:
      storageLocal().getItem<DataInfo<number>>(userKey)?.permissions ?? [],
    // 接口级别权限
    apiPermissions:
      storageLocal().getItem<DataInfo<number>>(userKey)?.apiPermissions ?? [],
    // 角色默认首页路径
    homePath: storageLocal().getItem<DataInfo<number>>(userKey)?.homePath ?? "",
    // 前端生成的验证码（按实际需求替换）
    verifyCode: "",
    // 判断登录页面显示哪个组件（0：登录（默认）、1：手机登录、2：二维码登录、3：注册、4：忘记密码）
    currentPage: 0,
    // 是否勾选了登录页的免登录
    isRemembered: false,
    // 登录页的免登录存储几天，默认7天
    loginDay: 7,
  }),
  actions: {
    /** 存储用户名 */
    SET_USERNAME(username: string) {
      this.username = username;
    },
    /** 存储昵称 */
    SET_NICKNAME(nickname: string) {
      this.nickname = nickname;
    },
    /** 存储角色 */
    SET_ROLE(role: string) {
      this.role = role;
    },
    /** 存储按钮级别权限 */
    SET_PERMS(permissions: Array<string>) {
      this.permissions = permissions;
    },
    /** 存储接口级别权限 */
    SET_API_PERMS(apiPermissions: Array<string>) {
      this.apiPermissions = apiPermissions;
    },
    /** 存储角色默认首页路径 */
    SET_HOME_PATH(homePath: string) {
      this.homePath = homePath;
    },
    /** 存储前端生成的验证码 */
    SET_VERIFYCODE(verifyCode: string) {
      this.verifyCode = verifyCode;
    },
    /** 存储登录页面显示哪个组件 */
    SET_CURRENTPAGE(value: number) {
      this.currentPage = value;
    },
    /** 存储是否勾选了登录页的免登录 */
    SET_ISREMEMBERED(bool: boolean) {
      this.isRemembered = bool;
    },
    /** 设置登录页的免登录存储几天 */
    SET_LOGINDAY(value: number) {
      this.loginDay = Number(value);
    },
    /** 登入（密码校验；开启 2FA 时返回挑战令牌） */
    async loginByUsername(data: LoginRequest) {
      return new Promise<LoginApiResult>((resolve, reject) => {
        getLogin(data)
          .then((res) => {
            if (isTwoFactorChallenge(res?.data)) {
              resolve(res);
              return;
            }
            if (res?.data && "accessToken" in res.data && res.data.accessToken) {
              setToken(res.data);
              resolve(res);
            } else {
              reject(new Error("Invalid authentication response"));
            }
          })
          .catch((error) => {
            reject(error);
          });
      });
    },
    /** 登录 2FA 二次验证或首次强制绑定 */
    async verifyTwoFactorLogin(data: VerifyTwoFactorLoginRequest) {
      return new Promise<TwoFactorLoginApiResult>((resolve, reject) => {
        verifyTwoFactorLoginApi(data)
          .then((res) => {
            if (res?.data?.accessToken) {
              setToken(res.data);
              resolve(res);
            } else {
              reject(new Error("Invalid authentication response"));
            }
          })
          .catch((error) => {
            reject(error);
          });
      });
    },
    /** 前端登出（调用后端接口清除在线用户记录） */
    async logOut() {
      try {
        await logoutApi();
      } catch {
        /* ignore */
      }
      this.clearLoginState();
    },
    /** 清理本地登录状态并回到登录页 */
    clearLoginState() {
      this.username = "";
      this.role = "";
      this.permissions = [];
      this.apiPermissions = [];
      this.homePath = "";
      removeToken();
      useMultiTagsStoreHook().handleTags("equal", [...routerArrays]);
      resetRouter();
      if (router.currentRoute.value.path !== "/login") {
        router.push("/login");
      }
    },
    /** 刷新`token` */
    async handRefreshToken(data) {
      return new Promise<RefreshTokenResult>((resolve, reject) => {
        refreshTokenApi(data)
          .then((res) => {
            if (res?.data?.accessToken) {
              setToken(res.data);
              resolve(res);
            } else {
              reject(new Error("Invalid token refresh response"));
            }
          })
          .catch((error) => {
            reject(error);
          });
      });
    },
  },
});

export function useUserStoreHook() {
  return useUserStore(store);
}
