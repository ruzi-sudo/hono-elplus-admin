const TRUTHY_ENV_VALUES: ReadonlySet<string> = new Set([
  "true",
  "1",
  "yes",
  "on",
]);
const FALSY_ENV_VALUES: ReadonlySet<string> = new Set([
  "false",
  "0",
  "no",
  "off",
]);

/**
 * 解析环境变量 OPEN_API_ENABLE_DOCS：
 * - 支持 true/1/yes/on 开启、false/0/no/off 关闭（忽略空白与大小写）；
 * - 未配置时非生产环境默认开启、生产环境默认关闭；
 * - 无法识别的非法值按 fail-closed 原则默认关闭。
 */
export function isOpenApiDocsEnabled(
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  const raw = env.OPEN_API_ENABLE_DOCS?.trim().toLowerCase();
  if (!raw) {
    return env.NODE_ENV !== "production";
  }
  if (TRUTHY_ENV_VALUES.has(raw)) {
    return true;
  }
  if (FALSY_ENV_VALUES.has(raw)) {
    return false;
  }
  return false;
}

/**
 * 解析开放 API 浏览器跨域白名单（OPEN_API_CORS_ORIGINS）。
 * 安全默认：未显式配置时返回空列表（拒绝任意浏览器跨域），且过滤通配符 `*` 与非法 Origin。
 */
export function resolveOpenApiCorsOrigins(
  env: NodeJS.ProcessEnv = process.env,
): string[] {
  const raw = env.OPEN_API_CORS_ORIGINS?.trim();
  if (!raw) return [];
  const origins = new Set<string>();
  for (const part of raw.split(",")) {
    const trimmed = part.trim();
    if (!trimmed || trimmed === "*") continue;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        origins.add(parsed.origin);
      }
    } catch {
      /* ignore malformed origin */
    }
  }
  return [...origins];
}
