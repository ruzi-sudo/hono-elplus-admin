import { http } from "@/utils/http";
import { LoginDataSchema, RefreshDataSchema } from "@hono-elplus-admin/shared/validation";
import { parseAuthResponse } from "./validation";
import type {
  LoginRequest,
  OperationResult,
  RefreshTokenRequest,
  RegisterRequest,
  ResetMinePasswordRequest,
  UpdateMineRequest,
  UserInfoResult,
  UserResult,
  RefreshTokenResult
} from "./schema";

/** 登录 */
export const getLogin = (data: LoginRequest): Promise<UserResult> => {
  return http
    .request<unknown>("post", "/api/login", { data })
    .then(response => parseAuthResponse(response, LoginDataSchema));
};

/** 注册 */
export const registerApi = (data: RegisterRequest) => {
  return http.request<OperationResult>("post", "/api/register", { data });
};

/** 刷新`token` */
export const refreshTokenApi = (data: RefreshTokenRequest): Promise<RefreshTokenResult> => {
  return http
    .request<unknown>("post", "/api/refresh-token", {
      data
    })
    .then(response => parseAuthResponse(response, RefreshDataSchema));
};

/** 退出登录 */
export const logoutApi = () => {
  return http.request<OperationResult>("post", "/api/logout");
};

/** 账户设置-个人信息 */
export const getMine = () => {
  return http.request<UserInfoResult>("get", "/api/mine");
};

/** 更新当前登录用户的个人信息 */
export const updateMine = (data: UpdateMineRequest) => {
  return http.request<OperationResult>("post", "/api/mine/update", { data });
};

/** 更新当前登录用户的密码 */
export const resetMinePassword = (data: ResetMinePasswordRequest) => {
  return http.request<OperationResult>("post", "/api/mine/reset-password", {
    data
  });
};

export type * from "./schema";
