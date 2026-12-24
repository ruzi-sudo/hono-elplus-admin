import { type RouterHistory, createWebHistory } from "vue-router";

function normalizeBasePath(base?: string): string {
  const trimmed = base?.trim() ?? "";
  if (!trimmed || trimmed === "." || trimmed === "./") {
    return "";
  }
  return trimmed;
}

/**
 * 解析 HTML5 History 模式的 base 路径。
 * 路由固定使用 HTML5 History 模式（createWebHistory），不使用 Hash 模式。
 */
export function resolveHistoryBase(
  routerHistory?: string,
  fallbackBase?: string,
): string {
  const raw = routerHistory?.trim() ?? "";
  const fallback = normalizeBasePath(fallbackBase);
  if (!raw) {
    return fallback;
  }

  const parts = raw.split(",").map((part) => part.trim());
  if (parts.length >= 2) {
    return normalizeBasePath(parts[1]) || fallback;
  }

  const single = parts[0];
  if (single === "h5" || single === "history" || single === "hash") {
    return fallback;
  }
  return normalizeBasePath(single) || fallback;
}

/** 获取路由历史模式（固定使用 HTML5 History 模式） */
export function getHistoryMode(
  routerHistory?: string,
  fallbackBase?: string,
): RouterHistory {
  return createWebHistory(resolveHistoryBase(routerHistory, fallbackBase));
}
