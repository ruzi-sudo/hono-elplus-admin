import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import {
  APP_KEY_PATTERN,
  APP_SIGNATURE_PATTERN,
  DEFAULT_SIGNATURE_WINDOW_SECONDS,
  MAX_APP_RATE_LIMIT_PER_MINUTE,
  MAX_SIGNATURE_WINDOW_SECONDS,
  MIN_APP_SECRET_LENGTH,
  MIN_SIGNATURE_WINDOW_SECONDS,
  OPEN_API_RATE_LIMITS,
} from "./constants";

export interface OpenApiAppConfig {
  appKey: string;
  secret: string;
  name: string;
  enabled: boolean;
  scopes: ReadonlySet<string>;
  allowedIps: ReadonlySet<string>;
  rateLimitPerMinute: number;
}

export interface CanonicalSignatureInput {
  timestamp: string;
  nonce: string;
  method: string;
  pathname: string;
  canonicalQuery: string;
  bodySha256: string;
}

const PLACEHOLDER_SECRET_PREFIXES = [
  "replace-with",
  "<secret",
  "your_",
  "your-",
  "changeme",
  "example",
];

function isPlaceholderSecret(secret: string): boolean {
  const lower = secret.trim().toLowerCase();
  return PLACEHOLDER_SECRET_PREFIXES.some((prefix) => lower.startsWith(prefix));
}

export function normalizeIpString(raw: string | undefined): string {
  if (!raw) return "";
  let ip = raw.trim();
  if (ip.startsWith("[") && ip.endsWith("]")) ip = ip.slice(1, -1);
  const zoneIndex = ip.indexOf("%");
  if (zoneIndex >= 0) ip = ip.slice(0, zoneIndex);
  if (ip.toLowerCase().startsWith("::ffff:")) ip = ip.slice(7);
  return isIP(ip) ? ip : "";
}

/**
 * 解析允许的签名时间偏移窗（秒），限制在 [30, 900] 安全区间内。
 */
export function resolveSignatureWindowSeconds(
  env: NodeJS.ProcessEnv = process.env,
): number {
  const raw = env.OPEN_API_TIMESTAMP_SKEW_SECONDS?.trim();
  if (!raw) return DEFAULT_SIGNATURE_WINDOW_SECONDS;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed)) return DEFAULT_SIGNATURE_WINDOW_SECONDS;
  return Math.min(
    MAX_SIGNATURE_WINDOW_SECONDS,
    Math.max(MIN_SIGNATURE_WINDOW_SECONDS, parsed),
  );
}

/**
 * 规范化 URL 查询串：按参数名与参数值稳定字典序排列并 RFC3986 编码拼接，
 * 避免客户端参数顺序差异导致验签失败，同时防止查询参数被篡改。
 */
export function canonicalizeQuery(urlOrSearch: URL | string): string {
  const searchParams =
    urlOrSearch instanceof URL
      ? urlOrSearch.searchParams
      : new URLSearchParams(
          urlOrSearch.startsWith("?") ? urlOrSearch.slice(1) : urlOrSearch,
        );

  const pairs: Array<[string, string]> = [];
  for (const [key, value] of searchParams.entries()) {
    pairs.push([key, value]);
  }
  if (pairs.length === 0) return "";

  return pairs
    .toSorted(([k1, v1], [k2, v2]) =>
      k1 === k2 ? (v1 < v2 ? -1 : v1 > v2 ? 1 : 0) : k1 < k2 ? -1 : 1,
    )
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
}

/** 计算原始请求体（字符串或二进制）的 64 位小写 SHA-256 摘要。 */
export function sha256Hex(rawBody: string | Uint8Array | ArrayBuffer): string {
  const hash = createHash("sha256");
  if (typeof rawBody === "string") {
    hash.update(rawBody, "utf8");
  } else if (rawBody instanceof ArrayBuffer) {
    hash.update(new Uint8Array(rawBody));
  } else {
    hash.update(rawBody);
  }
  return hash.digest("hex");
}

/** 构造 6 段换行分隔的签名原文，彻底消除字段边界拼接碰撞风险。 */
export function buildCanonicalString(input: CanonicalSignatureInput): string {
  return [
    input.timestamp.trim(),
    input.nonce.trim(),
    input.method.toUpperCase(),
    input.pathname,
    input.canonicalQuery,
    input.bodySha256.toLowerCase(),
  ].join("\n");
}

/** 计算 64 位小写十六进制 HMAC-SHA256 签名。 */
export function computeHmacSignature(
  secret: string,
  canonicalString: string,
): string {
  return createHmac("sha256", secret)
    .update(canonicalString, "utf8")
    .digest("hex");
}

/** 恒定时间比对 64 位小写十六进制 HMAC 签名，防止时序侧信道攻击。 */
export function verifySignatureConstantTime(
  providedSignature: string | undefined,
  expectedSignature: string,
): boolean {
  if (!providedSignature) return false;
  const normalizedProvided = providedSignature.trim().toLowerCase();
  if (!APP_SIGNATURE_PATTERN.test(normalizedProvided)) return false;
  if (!APP_SIGNATURE_PATTERN.test(expectedSignature)) return false;

  const left = Buffer.from(normalizedProvided, "hex");
  const right = Buffer.from(expectedSignature, "hex");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/**
 * 从环境变量 OPEN_API_APPS_JSON 解析开放应用凭证表（Fail-Closed）。
 * 任何禁用、格式不合规、密钥不足 32 位或使用占位符密钥的条目均被拒绝加载。
 */
export function loadOpenApiApps(
  env: NodeJS.ProcessEnv = process.env,
): Map<string, OpenApiAppConfig> {
  const apps = new Map<string, OpenApiAppConfig>();
  const rawJson = env.OPEN_API_APPS_JSON?.trim();
  if (!rawJson) return apps;

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    console.warn(
      "[OpenAPI] OPEN_API_APPS_JSON is not valid JSON; all protected apps disabled",
    );
    return apps;
  }

  if (!Array.isArray(parsed)) {
    console.warn("[OpenAPI] OPEN_API_APPS_JSON must be a JSON array");
    return apps;
  }

  for (const item of parsed) {
    if (!item || typeof item !== "object") continue;
    const record = item as Record<string, unknown>;
    const appKey =
      typeof record.appKey === "string" ? record.appKey.trim() : "";
    const secret =
      typeof record.secret === "string" ? record.secret.trim() : "";
    const enabled = record.enabled !== false;

    if (!enabled) continue;
    if (!APP_KEY_PATTERN.test(appKey)) {
      console.warn("[OpenAPI] Skipping app with invalid appKey format");
      continue;
    }
    if (secret.length < MIN_APP_SECRET_LENGTH || isPlaceholderSecret(secret)) {
      console.warn(
        `[OpenAPI] Skipping app "${appKey}" due to weak or placeholder secret (min ${MIN_APP_SECRET_LENGTH} chars required)`,
      );
      continue;
    }

    const name =
      typeof record.name === "string" && record.name.trim()
        ? record.name.trim().slice(0, 64)
        : appKey;

    const scopes = new Set<string>();
    if (Array.isArray(record.scopes)) {
      for (const scope of record.scopes) {
        if (typeof scope === "string" && scope.trim()) {
          scopes.add(scope.trim());
        }
      }
    }

    const allowedIps = new Set<string>();
    if (Array.isArray(record.allowedIps)) {
      for (const ipRaw of record.allowedIps) {
        if (typeof ipRaw !== "string") continue;
        const normalized = normalizeIpString(ipRaw);
        if (normalized) allowedIps.add(normalized);
      }
    }

    const rawLimit = Number(record.rateLimitPerMinute);
    const rateLimitPerMinute =
      Number.isInteger(rawLimit) && rawLimit >= 1
        ? Math.min(rawLimit, MAX_APP_RATE_LIMIT_PER_MINUTE)
        : OPEN_API_RATE_LIMITS.defaultAppKey.max;

    apps.set(appKey, {
      appKey,
      secret,
      name,
      enabled: true,
      scopes,
      allowedIps,
      rateLimitPerMinute,
    });
  }

  return apps;
}
