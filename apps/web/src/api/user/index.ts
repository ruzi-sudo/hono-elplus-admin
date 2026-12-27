import { http } from "@/utils/http";
import type {
  DisableTwoFactorRequest,
  EnableTwoFactorRequest,
  IdResult,
  LoginApiResult,
  LoginRequest,
  LoginResponseData,
  RefreshTokenRequest,
  RefreshTokenResult,
  RegenerateRecoveryCodesRequest,
  RegisterRequest,
  ResetMinePasswordRequest,
  SetupTwoFactorRequest,
  TwoFactorChallengeResult,
  TwoFactorEnableResult,
  TwoFactorLoginApiResult,
  TwoFactorRecoveryCodesResult,
  TwoFactorSetupResult,
  TwoFactorStatusResult,
  UpdateMineRequest,
  UserInfoResult,
  VerifyTwoFactorLoginRequest,
} from "./schema";

export function isTwoFactorChallenge(
  data: LoginResponseData | null | undefined,
): data is TwoFactorChallengeResult {
  return Boolean(
    data &&
      typeof data === "object" &&
      "requiresTwoFactor" in data &&
      data.requiresTwoFactor === true &&
      typeof data.challengeToken === "string",
  );
}

/** 登录（创建会话或返回 2FA 二次验证挑战） */
export const getLogin = (data: LoginRequest) => {
  return http.request<LoginApiResult>("post", "/api/v1/auth/sessions", {
    data,
  });
};

/** 登录 2FA 二次验证或首次强制绑定（换取正式会话） */
export const verifyTwoFactorLogin = (data: VerifyTwoFactorLoginRequest) => {
  return http.request<TwoFactorLoginApiResult>(
    "post",
    "/api/v1/auth/sessions/two-factor",
    { data },
  );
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

/** 获取当前用户 2FA 状态 */
export const getMineTwoFactor = () => {
  return http.request<TwoFactorStatusResult>("get", "/api/v1/profile/two-factor");
};

/** 初始化当前用户 2FA 绑定 */
export const setupMineTwoFactor = (data: SetupTwoFactorRequest) => {
  return http.request<TwoFactorSetupResult>(
    "post",
    "/api/v1/profile/two-factor/setup",
    { data },
  );
};

/** 验证并启用当前用户 2FA */
export const enableMineTwoFactor = (data: EnableTwoFactorRequest) => {
  return http.request<TwoFactorEnableResult>(
    "post",
    "/api/v1/profile/two-factor/enable",
    { data },
  );
};

/** 关闭当前用户 2FA */
export const disableMineTwoFactor = (data: DisableTwoFactorRequest) => {
  return http.request<void>("post", "/api/v1/profile/two-factor/disable", {
    data,
  });
};

/** 重新生成当前用户 2FA 恢复码 */
export const regenerateMineRecoveryCodes = (
  data: RegenerateRecoveryCodesRequest,
) => {
  return http.request<TwoFactorRecoveryCodesResult>(
    "post",
    "/api/v1/profile/two-factor/recovery-codes",
    { data },
  );
};

export type * from "./schema";
