/**
 * 开放 API 服务（apps/open-api）配置型常量集中管理模块。
 *
 * 敏感凭证（OPEN_API_APPS_JSON、REDIS_PASSWORD 等）与随环境变化的地址统一由环境变量提供；
 * 本文件集中维护端口、安全阈值、签名头名称、限流规则、日志脱敏清单及开放文档配置。
 */

// ============================================================
// 一、服务启动、路径前缀与网络超时 / 大小硬上限
// ============================================================
/** 服务名称标识 */
export const OPEN_API_SERVICE_NAME = "open-api" as const;
/** 开放 API 默认监听端口（与后台管理 apps/server 的 8080 隔离） */
export const DEFAULT_OPEN_API_PORT = 8081;
/** 开放 API 统一路径前缀 */
export const OPEN_API_BASE_PATH = "/open/v1";
/** 开放 API 版本号（对外元信息与 OpenAPI 文档展示） */
export const OPEN_API_DOC_VERSION = "1.0.0";
/** 开放 API 文档标题 */
export const OPEN_API_DOC_TITLE = "PureAdmin Open API";
/** 开放 API 文档后缀 */
export const OPEN_API_DOC_SUFFIX = "公共接口";
/** Scalar 文档本地状态隔离 slug */
export const OPEN_API_DOC_SLUG = "pureadmin-open-api";
/** 固定版本 Scalar 前端独立包 CDN 地址（禁止浮动 latest） */
export const DEFAULT_SCALAR_CDN_URL =
  "https://cdn.jsdelivr.net/npm/@scalar/api-reference@1.89.0";
/** 生产环境 HSTS 响应头 */
export const HSTS_MAX_AGE_HEADER = "max-age=31536000; includeSubDomains";

/** HTTP 空闲连接超时（秒）：公网环境收紧为 15 秒，缓解 Slowloris DoS */
export const OPEN_API_IDLE_TIMEOUT_SECONDS = 15;
/** HTTP 单次请求体最大字节数（1 MiB）：公网严格限体，防内存耗尽 DoS */
export const OPEN_API_MAX_REQUEST_BODY_BYTES = 1024 * 1024;
/** 单次请求处理最大超时时间（毫秒） */
export const OPEN_API_REQUEST_TIMEOUT_MS = 15_000;
/** 健康检查 Redis ping 超时（毫秒） */
export const HEALTH_CHECK_TIMEOUT_MS = 1500;
/** Redis 建连快速失败超时（毫秒）：避免 Redis 不可达时阻塞公网请求至 504 */
export const OPEN_API_REDIS_CONNECT_TIMEOUT_MS = 600;
/** Redis 建连失败后的熔断冷却期（毫秒） */
export const OPEN_API_REDIS_COOLDOWN_MS = 5_000;

// ============================================================
// 二、CORS 与文档公开路径配置
// ============================================================
/** 开放 API 允许的 HTTP 请求方法（对外仅开放标准 GET/POST/OPTIONS） */
export const OPEN_API_CORS_METHODS = ["GET", "POST", "OPTIONS"] as const;

/** 开放 API 签名与追踪请求头名称 */
export const APP_KEY_HEADER = "X-App-Key";
export const APP_SECRET_HEADER = "X-App-Secret";
export const APP_TIMESTAMP_HEADER = "X-App-Timestamp";
export const APP_NONCE_HEADER = "X-App-Nonce";
export const APP_SIGNATURE_HEADER = "X-App-Signature";

/** CORS 允许客户端携带的请求头 */
export const OPEN_API_CORS_ALLOW_HEADERS = [
  "Content-Type",
  APP_KEY_HEADER,
  APP_TIMESTAMP_HEADER,
  APP_NONCE_HEADER,
  APP_SIGNATURE_HEADER,
  "X-Request-Id",
] as const;

/** CORS 允许客户端读取的响应头 */
export const OPEN_API_CORS_EXPOSE_HEADERS = [
  "X-Request-Id",
  "X-RateLimit-Limit",
  "X-RateLimit-Remaining",
  "X-RateLimit-Reset",
] as const;

/** 文档路径前缀与机器可读只读路径集合 */
export const OPEN_API_DOCS_PATH = `${OPEN_API_BASE_PATH}/docs`;
export const OPEN_API_LLMS_PATHS = [
  `${OPEN_API_DOCS_PATH}/llms.txt`,
  `${OPEN_API_DOCS_PATH}/llm.txt`,
  `${OPEN_API_BASE_PATH}/llms.txt`,
] as const;
export const OPEN_API_PUBLIC_DOC_MACHINE_PATHS: ReadonlySet<string> = new Set([
  `${OPEN_API_DOCS_PATH}/openapi.json`,
  ...OPEN_API_LLMS_PATHS,
]);
export const OPEN_API_LOG_SKIP_PATHS: ReadonlySet<string> = new Set([
  OPEN_API_DOCS_PATH,
  `${OPEN_API_DOCS_PATH}/`,
  `${OPEN_API_DOCS_PATH}/openapi.json`,
  ...OPEN_API_LLMS_PATHS,
]);

/** OpenAPI 3.1 公开接口白名单 Tag（决定导出与侧边栏顺序） */
export const PUBLIC_API_TAGS = [
  "公共基础服务",
  "公共信息服务",
  "开放接入示例",
] as const;

// ============================================================
// 三、HMAC-SHA256 签名与防重放安全基线
// ============================================================
/** 允许的签名时间戳偏移窗默认值（秒，±300s = 5 分钟） */
export const DEFAULT_SIGNATURE_WINDOW_SECONDS = 300;
/** 时间戳偏移窗允许配置的最小值/最大值（秒） */
export const MIN_SIGNATURE_WINDOW_SECONDS = 30;
export const MAX_SIGNATURE_WINDOW_SECONDS = 900;
/** 应用 Secret 要求的最小字符长度 */
export const MIN_APP_SECRET_LENGTH = 32;
/** 应用 AppKey 合法格式 */
export const APP_KEY_PATTERN = /^[a-zA-Z0-9_-]{8,64}$/;
/** Nonce 合法格式（16-64 位 URL 安全字符） */
export const APP_NONCE_PATTERN = /^[a-zA-Z0-9_-]{16,64}$/;
/** HMAC-SHA256 64 位小写十六进制签名格式 */
export const APP_SIGNATURE_PATTERN = /^[0-9a-f]{64}$/;
/** 合法 X-Request-Id 格式（防止日志注入） */
export const REQUEST_ID_PATTERN = /^[a-zA-Z0-9._-]{1,64}$/;
/** 进程内防重放降级缓存上限（防内存耗尽） */
export const MAX_FALLBACK_NONCE_ENTRIES = 50_000;
/** 可信反向代理最大跳数上限 */
export const MAX_TRUSTED_PROXY_HOPS = 10;

// ============================================================
// 四、分级限流阈值与分页/负载约束
// ============================================================
export const OPEN_API_RATE_LIMITS = {
  /** 全站按来源 IP 兜底限流（每分钟） */
  globalIp: {
    max: 120,
    windowSeconds: 60,
  },
  /** 公开匿名接口按来源 IP 严格限流（每分钟） */
  publicIp: {
    max: 60,
    windowSeconds: 60,
  },
  /** 验签失败惩罚限流（单 IP 每 5 分钟最多 20 次失败，防扫描与撞库） */
  authFailureIp: {
    max: 20,
    windowSeconds: 5 * 60,
  },
  /** 受保护端点单 AppKey 默认限流（每分钟） */
  defaultAppKey: {
    max: 300,
    windowSeconds: 60,
  },
} as const;

/** 单应用允许配置的每分钟限流上限 */
export const MAX_APP_RATE_LIMIT_PER_MINUTE = 10_000;
/** 公开公告列表分页默认值与上限 */
export const DEFAULT_ANNOUNCEMENT_PAGE = 1;
export const MAX_ANNOUNCEMENT_PAGE = 1000;
export const DEFAULT_ANNOUNCEMENT_LIMIT = 10;
export const MAX_ANNOUNCEMENT_LIMIT = 50;

// ============================================================
// 五、请求日志截断上限与敏感脱敏清单
// ============================================================
/** 日志单条最大输出字符数 */
export const LOG_MAX_BODY_CHARS = 1000;
/** 日志读取请求体最大字节数（16 KiB） */
export const LOG_MAX_BODY_BYTES = 16 * 1024;
/** 日志递归脱敏字段名（小写） */
export const LOG_SENSITIVE_FIELDS: ReadonlySet<string> = new Set([
  "secret",
  "appsecret",
  "secretkey",
  "token",
  "accesstoken",
  "refreshtoken",
  "apikey",
  "password",
  "signature",
  "authorization",
  "x-app-secret",
  "x-app-signature",
  "x-api-key",
]);
