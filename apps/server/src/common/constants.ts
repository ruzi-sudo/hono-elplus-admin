/**
 * 后端服务端配置型常量集中管理模块。
 *
 * 敏感密钥及随环境变化的地址仍由环境变量 `process.env` 提供；
 * 本文件统一维护默认值、安全阈值、Cookie 配置、限流规则、日志脱敏与通用上限，便于集中查阅与调整。
 */

// ============================================================
// 一、服务启动、API 路径与 CORS 默认配置
// ============================================================
/** 应用名称标识 */
export const APP_NAME = "HonoElplusAdmin";
/** 后端 HTTP 服务默认监听端口（未配置 PORT 环境变量时生效） */
export const DEFAULT_SERVER_PORT = 8080;
/** HTTP 服务空闲连接超时时间（秒），平衡慢查询兼容性与 Slowloris DoS 防护 */
export const SERVER_IDLE_TIMEOUT_SECONDS = 30;
/** HTTP 单次请求体最大允许字节数（4 MiB，收紧 Bun 默认 128 MiB 上限防内存耗尽 DoS） */
export const SERVER_MAX_REQUEST_BODY_BYTES = 4 * 1024 * 1024;
/** 定期清理过期在线用户记录的巡检间隔（毫秒，默认 60 秒） */
export const ONLINE_SWEEP_INTERVAL_MS = 60_000;

/** REST API 统一路由前缀 */
export const API_BASE_PATH = "/api/v1";
/** OpenAPI / Scalar 接口文档标题 */
export const API_DOC_TITLE = "PureAdmin API";
/** OpenAPI / Scalar 接口文档后缀 */
export const API_DOC_SUFFIX = "接口文档";
/** OpenAPI / Scalar 接口文档版本号 */
export const API_DOC_VERSION = "7.0.0";
/** Scalar 文档唯一 slug（用于隔离浏览器本地 persistAuth 存储） */
export const API_DOC_SLUG = "pureadmin-api";
/** Scalar 前端独立包固定版本 CDN 地址（避免加载浮动 latest 版本；可通过环境变量 SCALAR_CDN_URL 替换为自托管地址） */
export const DEFAULT_SCALAR_CDN_URL =
  "https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.89.0";
/** 生产环境 HSTS 响应头配置（1 年，包含子域） */
export const HSTS_MAX_AGE_HEADER = "max-age=31536000; includeSubDomains";

/** 开发环境默认允许的前端跨域来源（未配置 CORS_ORIGINS 时兜底） */
export const DEFAULT_DEV_CORS_ORIGINS = [
  "http://localhost:8848",
  "http://127.0.0.1:8848",
] as const;

/** CORS 允许的 HTTP 请求方法 */
export const CORS_ALLOW_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "OPTIONS",
] as const;

/** CORS 允许客户端发送的自定义请求头 */
export const CORS_ALLOW_HEADERS = [
  "Content-Type",
  "Authorization",
  "X-Client-Public-IP",
  "X-Request-Id",
  "X-Requested-With",
] as const;

/** CORS 允许前端读取的响应头 */
export const CORS_EXPOSE_HEADERS = [
  "Location",
  "X-RateLimit-Limit",
  "X-RateLimit-Remaining",
  "X-RateLimit-Reset",
] as const;

// ============================================================
// 二、认证、会话与密码强度策略
// ============================================================
/** Better Auth 内部基础挂载路径 */
export const AUTH_BASE_PATH = "/api/auth";
/** Better Auth 内部映射账号使用的占位邮箱域名 */
export const AUTH_EMAIL_DOMAIN = "auth.local";
/** BETTER_AUTH_SECRET 环境变量要求的最小字符长度 */
export const AUTH_SECRET_MIN_LENGTH = 32;

/** 新密码 / 修改密码的最小长度 */
export const PASSWORD_MIN_LENGTH = 8;
/** 历史存量账号兼容校验的最小密码长度 */
export const PASSWORD_LEGACY_MIN_LENGTH = 6;
/** 密码允许的最大长度 */
export const PASSWORD_MAX_LENGTH = 128;
/** bcrypt 密码哈希计算轮数（cost factor） */
export const PASSWORD_HASH_ROUNDS = 10;
/** 密码复杂度校验失败提示（面向 API/OpenAPI，需保持英文） */
export const PASSWORD_POLICY_MESSAGE =
  "Password must be 8-128 chars using at least 2 types of letters, digits, or symbols";

/** Better Auth 持久化会话总有效期（秒，默认 7 天） */
export const SESSION_EXPIRES_IN_SECONDS = 7 * 24 * 60 * 60;
/** Better Auth 会话滑动续期刷新阈值（秒，默认 24 小时） */
export const SESSION_UPDATE_AGE_SECONDS = 24 * 60 * 60;

/** 浏览器 HttpOnly 刷新令牌 Cookie 名称 */
export const REFRESH_TOKEN_COOKIE_NAME = "pureadmin_refresh_token";
/** 刷新令牌 Cookie 生效路径（覆盖登录、续期与登出接口，支持同浏览器旧会话回收） */
export const REFRESH_TOKEN_COOKIE_PATH = `${API_BASE_PATH}/auth`;
/** 历史刷新令牌 Cookie 路径（登录/刷新/登出时同步过期清理，避免覆盖新路径 Cookie） */
export const LEGACY_REFRESH_TOKEN_COOKIE_PATH = `${API_BASE_PATH}/auth/tokens`;

/** 2FA TOTP 发行方名称（展示在 Authenticator App 中） */
export const TWO_FACTOR_ISSUER = APP_NAME;
/** 2FA TOTP 验证码位数 */
export const TWO_FACTOR_TOTP_DIGITS = 6;
/** 2FA TOTP 时间步长（秒） */
export const TWO_FACTOR_TOTP_PERIOD_SECONDS = 30;
/** 2FA TOTP 允许前后时钟偏移步长（±30 秒） */
export const TWO_FACTOR_TOTP_WINDOW_STEPS = 1;
/** 2FA 绑定待确认密钥在 Redis 中的有效期（秒，默认 10 分钟） */
export const TWO_FACTOR_SETUP_TTL_SECONDS = 10 * 60;
/** 2FA 两步登录挑战令牌有效期（秒，默认 5 分钟） */
export const TWO_FACTOR_CHALLENGE_TTL_SECONDS = 5 * 60;
/** 2FA 一次性恢复码默认生成数量 */
export const TWO_FACTOR_BACKUP_CODE_COUNT = 8;
/** 2FA 已核验 TOTP 时间步长防重放窗口（秒） */
export const TWO_FACTOR_REPLAY_TTL_SECONDS = 90;

// ============================================================
// 三、Scalar / OpenAPI 接口文档访问认证
// ============================================================
/** 接口文档登录态 Cookie 名称 */
export const DOCS_SESSION_COOKIE_NAME = "pureadmin_docs_session";
/** 接口文档登录态有效期（秒，默认 8 小时） */
export const DOCS_SESSION_TTL_SECONDS = 8 * 60 * 60;
/** 接口文档路由与 Cookie 生效前缀 */
export const DOCS_COOKIE_PATH = `${API_BASE_PATH}/docs`;
/** OpenAPI Bearer 鉴权方案名称 */
export const BEARER_SECURITY_SCHEME_NAME = "BearerAuth";
/** 公开给 AI Agent 的 llms.txt 文本入口（标准入口与兼容别名） */
export const LLMS_PUBLIC_PATHS = [
  `${DOCS_COOKIE_PATH}/llms.txt`,
  `${DOCS_COOKIE_PATH}/llm.txt`,
  `${API_BASE_PATH}/llms.txt`,
] as const;
/** 请求日志中间件跳过的只读文档路径集合 */
export const LOG_SKIP_DOC_PATHS: ReadonlySet<string> = new Set([
  DOCS_COOKIE_PATH,
  `${DOCS_COOKIE_PATH}/`,
  `${DOCS_COOKIE_PATH}/openapi.json`,
  ...LLMS_PUBLIC_PATHS,
]);

// ============================================================
// 四、接口限流策略（时间窗口内允许的最大请求次数）
// ============================================================
export const RATE_LIMITS = {
  /** 登录接口限流：单 IP、单 IP+账号、单账号全局预算（5 分钟窗口） */
  login: {
    /** 单个来源 IP 在窗口内的最大登录尝试次数 */
    ipMax: 60,
    /** 单个来源 IP 针对同一账号的最大登录尝试次数 */
    ipAccountMax: 10,
    /** 单个账号在所有 IP 下的全局最大登录尝试次数 */
    accountMax: 50,
    /** 限流统计时间窗口（秒） */
    windowSeconds: 5 * 60,
  },
  /** 自助注册接口限流（15 分钟窗口） */
  register: {
    /** 单个来源 IP 在窗口内的最大注册次数 */
    ipMax: 10,
    /** 限流统计时间窗口（秒） */
    windowSeconds: 15 * 60,
  },
  /** 令牌刷新接口限流（5 分钟窗口） */
  refresh: {
    /** 单个来源 IP 在窗口内的最大刷新次数 */
    ipMax: 60,
    /** 限流统计时间窗口（秒） */
    windowSeconds: 5 * 60,
  },
  /** 个人中心修改密码限流（5 分钟窗口） */
  profilePassword: {
    /** 单个用户在窗口内的最大改密尝试次数 */
    userMax: 10,
    /** 单个来源 IP 在窗口内的最大改密尝试次数 */
    ipMax: 30,
    /** 限流统计时间窗口（秒） */
    windowSeconds: 5 * 60,
  },
  /** Scalar / OpenAPI 文档登录与 Basic Auth 限流（5 分钟窗口） */
  docsLogin: {
    /** 单个来源 IP 在窗口内的最大尝试次数 */
    ipMax: 15,
    /** 全局汇总最大尝试次数 */
    globalMax: 50,
    /** 限流统计时间窗口（秒） */
    windowSeconds: 5 * 60,
  },
  /** 2FA 两步登录二次校验限流（5 分钟窗口） */
  twoFactorVerify: {
    /** 单个来源 IP 在窗口内的最大校验尝试次数 */
    ipMax: 30,
    /** 单个挑战令牌的最大校验尝试次数 */
    challengeMax: 5,
    /** 限流统计时间窗口（秒） */
    windowSeconds: 5 * 60,
  },
  /** 个人中心 2FA 绑定/开关/重置恢复码限流（5 分钟窗口） */
  twoFactorManage: {
    /** 单个用户在窗口内的最大操作次数 */
    userMax: 15,
    /** 单个来源 IP 在窗口内的最大操作次数 */
    ipMax: 45,
    /** 限流统计时间窗口（秒） */
    windowSeconds: 5 * 60,
  },
} as const;

// ============================================================
// 五、分页默认参数、批量操作上限与内置受保护角色
// ============================================================
/** 分页查询默认起始页码 */
export const DEFAULT_PAGE = 1;
/** 分页查询默认每页条数 */
export const DEFAULT_PAGE_LIMIT = 20;
/** 分页查询允许的最大每页条数 */
export const MAX_PAGE_LIMIT = 100;

/** 批量删除接口（用户/日志）单次允许的最大 ID 数量 */
export const MAX_BATCH_DELETE_IDS = 100;
/** 同级菜单拖拽排序接口单次允许提交的最大菜单 ID 数量 */
export const MAX_REORDER_MENU_IDS = 500;

/** 内置超级管理员角色编码 */
export const SYSTEM_ADMIN_ROLE_CODE = "admin";
/** 内置普通用户角色编码 */
export const DEFAULT_USER_ROLE_CODE = "common";
/** 禁止删除或修改核心编码的系统受保护角色集合 */
export const PROTECTED_ROLE_CODES: ReadonlySet<string> = new Set([
  SYSTEM_ADMIN_ROLE_CODE,
  DEFAULT_USER_ROLE_CODE,
]);

// ============================================================
// 六、请求日志与系统审计日志截断上限及敏感字段脱敏清单
// ============================================================
/** 控制台请求/响应日志单条最大输出字符数 */
export const LOG_MAX_BODY_CHARS = 2000;
/** 日志中间件读取与记录请求体/响应体的最大字节数（默认 64 KiB） */
export const LOG_MAX_BODY_BYTES = 64 * 1024;
/** 系统审计日志主表 request_params 字段最大保存字符数 */
export const LOG_REQUEST_PARAMS_MAX_CHARS = 500;
/** 系统审计日志主表 response_data 字段最大保存字符数 */
export const LOG_RESPONSE_DATA_MAX_CHARS = 2000;
/** 系统审计日志异常摘要最大截断字符数 */
export const LOG_ERROR_SUMMARY_MAX_CHARS = 100;

/** 日志记录时需递归替换为 [REDACTED] 的敏感字段名（全小写匹配） */
export const LOG_SENSITIVE_FIELDS: ReadonlySet<string> = new Set([
  "password",
  "confirmpassword",
  "currentpassword",
  "newpassword",
  "oldpassword",
  "accesstoken",
  "refreshtoken",
  "token",
  "secret",
  "secretkey",
  "apikey",
  "accesskey",
  "authorization",
  "x-api-key",
  "totpcode",
  "twofactorcode",
  "recoverycode",
  "challengetoken",
  "twofactorsecret",
  "otpauthurl",
  "backupcodes",
]);

/** 审计日志记录请求头/响应头时需脱敏的敏感 Header 名称（全小写匹配） */
export const LOG_SENSITIVE_HEADERS: ReadonlySet<string> = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
]);

// ============================================================
// 七、客户端 IP 解析与公网归属地查询缓存配置
// ============================================================
/** 本地开发回环模式下接收前端公网 IP 探测结果的请求头名称 */
export const CLIENT_PUBLIC_IP_HEADER = "x-client-public-ip";
/** 公网 IP 归属地进程内缓存有效期（毫秒，默认 6 小时） */
export const IP_ADDRESS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
/** 公网 IP 归属地进程内缓存最大条目数 */
export const IP_ADDRESS_CACHE_MAX_SIZE = 1000;
/** 外部公网 IP 归属地接口请求超时时间（毫秒） */
export const IP_LOOKUP_TIMEOUT_MS = 3000;
/** 公网 IP 归属地查询接口基础地址 */
export const IP_LOOKUP_BASE_URL = "https://ipwho.is";
/** TRUST_PROXY_HOPS 允许配置的最大受信任反向代理跳数 */
export const MAX_TRUSTED_PROXY_HOPS = 10;
