export const DEFAULT_SIDEBAR_WIDTH = 260;
export const COMPACT_SIDEBAR_WIDTH = 210;
export const MIN_SIDEBAR_WIDTH = 180;
export const MAX_SIDEBAR_WIDTH = 360;

export type SidebarWidthSetting = boolean | number;

/** 将配置值解析为合法像素宽度，默认保持当前 260px 状态 */
export function resolveSidebarWidth(value?: SidebarWidthSetting): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.min(
      MAX_SIDEBAR_WIDTH,
      Math.max(MIN_SIDEBAR_WIDTH, Math.round(value)),
    );
  }
  return value === true ? COMPACT_SIDEBAR_WIDTH : DEFAULT_SIDEBAR_WIDTH;
}

/** 将侧边栏宽度写入全局 CSS 变量 */
export function applySidebarWidth(value?: SidebarWidthSetting): number {
  const width = resolveSidebarWidth(value);
  if (typeof document !== "undefined") {
    document.documentElement.style.setProperty(
      "--pure-sidebar-width",
      `${width}px`,
    );
  }
  return width;
}
