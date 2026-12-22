import { http } from "@/utils/http";
import type {
  IdResult,
  LoginRequest,
  RefreshTokenRequest,
  RefreshTokenResult,
  RegisterRequest,
  ResetMinePasswordRequest,
  UpdateMineRequest,
  UserInfoResult,
  UserResult,
} from "./schema";

/** 登录（创建会话） */
export const getLogin = (data: LoginRequest) => {
  return http.request<UserResult>("post", "/api/v1/auth/sessions", { data });
};

/** 注册 */
export const registerApi = (data: RegisterRequest) => {
  return http.request<IdResult>("post", "/api/v1/auth/registrations", { data });
};

/** 刷新 token */
export const refreshTokenApi = (data: RefreshTokenRequest) => {
  return http.request<RefreshTokenResult>("post", "/api/v1/auth/tokens", {
    data,
  });
};

/** 退出登录（注销当前会话） */
export const logoutApi = () => {
  return http.request<void>("delete", "/api/v1/auth/sessions/current");
};

/** 账户设置-个人信息 */
export const getMine = () => {
  return http.request<UserInfoResult>("get", "/api/v1/profile");
};

/** 更新当前登录用户的个人信息 */
export const updateMine = (data: UpdateMineRequest) => {
  return http.request<UserInfoResult>("patch", "/api/v1/profile", { data });
};

/** 更新当前登录用户的密码 */
export const resetMinePassword = (data: ResetMinePasswordRequest) => {
  return http.request<void>("put", "/api/v1/profile/password", { data });
};

export type * from "./schema";
