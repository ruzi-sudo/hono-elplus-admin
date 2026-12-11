/**
 * 统一接口响应结构
 */
export interface ApiResult<T = Record<string, never>> {
  code: number;
  msg: string;
  data: T | null;
  requestId?: string;
  msgParams?: Record<string, string | number>;
  errors?: ApiFieldError[];
}

/** Safe field validation details; input values and raw validator messages are excluded. */
export interface ApiFieldError {
  field: string;
  code: string;
  msg: string;
}

/** Supported API and application language identifiers. */
export const SUPPORTED_LOCALES = ["zh", "en"] as const;
/** A supported language, independent of regional transport tags. */
export type ApiLocale = (typeof SUPPORTED_LOCALES)[number];

/**
 * 通用分页查询参数
 */
export interface PaginationQuery {
  pageNum: number;
  pageSize: number;
}

/**
 * 通用分页响应结构
 */
export interface PaginationResult<T> {
  list: T[];
  total: number;
  pageSize: number;
  currentPage: number;
}

/** 通用与细粒度业务状态码（作为唯一 i18n 映射键）。 */
export const BIZ_CODE = {
  OK: 0,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  REQUEST_TIMEOUT: 408,
  CONFLICT: 409,
  PAYLOAD_TOO_LARGE: 413,
  TOO_MANY_REQUESTS: 429,
  INTERNAL_ERROR: 500,
  SERVICE_UNAVAILABLE: 503,
  GATEWAY_TIMEOUT: 504,
  INVALID_PARAMS: 10001,
  SESSION_EXPIRED: 10002,
  /** Existing legacy resource/protection business category; preserve its numeric semantics. */
  RESOURCE_ERROR: 10003,
  PERMISSION_DENIED: 10005,
  NETWORK_ERROR: 10006,

  // Auth (11xxx)
  AUTH_INVALID_CREDENTIALS: 11001,
  AUTH_DISABLED: 11002,
  AUTH_CURRENT_PASSWORD: 11003,
  AUTH_PASSWORD_MISMATCH: 11004,
  AUTH_PASSWORD_LENGTH: 11005,

  // User (12xxx)
  USER_EXISTS: 12001,
  USER_NOT_FOUND: 12002,
  USER_PROTECTED: 12003,

  // Role (13xxx)
  ROLE_NOT_FOUND: 13001,
  ROLE_EXISTS: 13002,
  ROLE_RESERVED: 13003,
  ROLE_PROTECTED: 13004,
  ROLE_HOME_GRANT: 13005,
  ROLE_HOME_INVALID: 13006,
  ROLE_PAGE_MISSING: 13007,
  ROLE_API_MISSING: 13008,

  // Menu (14xxx)
  MENU_NOT_FOUND: 14001,
  MENU_HOME_IN_USE: 14002,
  MENU_PARENT_MISSING: 14003,
  MENU_SELF_PARENT: 14004,
  MENU_NAME_EXISTS: 14005,
  MENU_PATH_EXISTS: 14006,
  MENU_SELF_OR_DESCENDANT: 14007,
  MENU_BUTTON_CANNOT_PARENT: 14008,

  // Permission (15xxx)
  PERMISSION_NOT_FOUND: 15001,
  PERMISSION_ASSIGNED: 15002,
  PERMISSION_HOME_GRANT: 15003,
  PERMISSION_PAGE_GRANT: 15004,
  PERMISSION_API_GRANT: 15005,
  PERMISSION_BUILTIN_ROLE: 15006,
  PERMISSION_ADMIN_ONLY: 15007,
  PERMISSION_BUTTON_ADMIN_ONLY: 15008,
  PERMISSION_BUTTON_EDIT_ADMIN_ONLY: 15009,
  PERMISSION_MENU_GRANT: 15010,
  PERMISSION_BUTTON_DELETE_ADMIN_ONLY: 15011
} as const;

export type BizCode = (typeof BIZ_CODE)[keyof typeof BIZ_CODE];
