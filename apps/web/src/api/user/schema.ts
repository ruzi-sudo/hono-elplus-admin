export type Result<T> = {
  data: T;
};

export type IdResult = Result<{ id: number }>;

export type LoginRequest = {
  username: string;
  password: string;
};

export type RegisterRequest = {
  username: string;
  email: string;
  password: string;
  confirmPassword: string;
};

export type RefreshTokenRequest = {
  refreshToken?: string;
};

export type LoginResult = {
  username: string;
  role: string;
  permissions: string[];
  apiPermissions: string[];
  homePath: string;
  accessToken: string;
  refreshToken: string;
  expires: string;
};

export type TwoFactorChallengeResult =
  | {
      requiresTwoFactor: true;
      setupRequired: false;
      challengeToken: string;
      expiresIn: number;
    }
  | {
      requiresTwoFactor: true;
      setupRequired: true;
      challengeToken: string;
      expiresIn: number;
      secret: string;
      otpauthUrl: string;
      issuer: string;
      accountName: string;
    };

export type LoginResponseData = LoginResult | TwoFactorChallengeResult;
export type LoginApiResult = Result<LoginResponseData>;

export type VerifyTwoFactorLoginRequest = {
  challengeToken: string;
  twoFactorCode: string;
};

export type TwoFactorLoginResult = LoginResult & {
  backupCodes?: string[];
};

export type TwoFactorLoginApiResult = Result<TwoFactorLoginResult>;

export type UserResult = Result<LoginResult>;

export type RefreshTokenResult = Result<{
  username: string;
  role: string;
  permissions: string[];
  apiPermissions: string[];
  homePath: string;
  accessToken: string;
  refreshToken: string;
  expires: string;
}>;

export type UserInfo = {
  id: number;
  username: string;
  email: string;
  status: number;
  twoFactorEnabled: number;
  twoFactorConfirmedAt: string | null;
  twoFactorRecoveryCodesRemaining: number;
  roleId: number | null;
  roleCode: string;
  roleName: string;
  remark: string;
  description: string;
};

export type UserInfoResult = Result<UserInfo>;

export type UpdateMineRequest = {
  username?: string;
  email?: string;
  remark?: string;
};

export type ResetMinePasswordRequest = {
  currentPassword: string;
  password: string;
};

export type TwoFactorStatus = {
  enabled: boolean;
  configured: boolean;
  confirmedAt: string | null;
  recoveryCodesRemaining: number;
};

export type TwoFactorStatusResult = Result<TwoFactorStatus>;

export type SetupTwoFactorRequest = {
  currentPassword: string;
};

export type TwoFactorSetupData = {
  secret: string;
  otpauthUrl: string;
  issuer: string;
  accountName: string;
  expiresIn: number;
};

export type TwoFactorSetupResult = Result<TwoFactorSetupData>;

export type EnableTwoFactorRequest = {
  totpCode: string;
};

export type TwoFactorEnableData = {
  enabled: true;
  confirmedAt: string;
  backupCodes: string[];
};

export type TwoFactorEnableResult = Result<TwoFactorEnableData>;

export type DisableTwoFactorRequest = {
  currentPassword: string;
  twoFactorCode: string;
};

export type RegenerateRecoveryCodesRequest = {
  currentPassword: string;
  totpCode: string;
};

export type TwoFactorRecoveryCodesData = {
  backupCodes: string[];
};

export type TwoFactorRecoveryCodesResult = Result<TwoFactorRecoveryCodesData>;
