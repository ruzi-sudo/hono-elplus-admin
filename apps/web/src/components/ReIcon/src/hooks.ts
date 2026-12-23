import type { iconType } from "./types";
import { normalizeOfflineIconName } from "./normalizeIconName";
import { h, defineComponent, type Component } from "vue";
import { FontIcon, IconifyIconOffline } from "../index";

const ifReg = /^IF-([A-Za-z0-9_-]+)(?: ([A-Za-z0-9_-]+))?$/;
const safeIconNameReg = /^[A-Za-z0-9][A-Za-z0-9:/_-]*$/;

/**
 * 支持 `iconfont`、SVG 函数组件以及 `iconify` 图标。
 * 为防范 XSS，禁止将原始 `<svg>` HTML 字符串或外部图片 URL 注入 DOM。
 * @param icon 必传 图标
 * @param attrs 可选 iconType 属性
 * @returns Component
 */
export function useRenderIcon(icon: any, attrs?: iconType): Component {
  if (typeof icon === "string") {
    const trimmed = icon.trim();
    const ifMatch = ifReg.exec(trimmed);
    if (ifMatch) {
      const iconName = ifMatch[1];
      const iconType = ifMatch[2] ?? iconName;
      return defineComponent({
        name: "FontIcon",
        render() {
          return h(FontIcon, {
            icon: iconName,
            iconType,
            ...attrs,
          });
        },
      });
    }
    if (!trimmed || trimmed.includes("://") || !safeIconNameReg.test(trimmed)) {
      return defineComponent({
        name: "EmptyIcon",
        render: () => null,
      });
    }
    // Iconify 使用 `prefix:name`，同时兼容接口返回的 `prefix/name`。
    return defineComponent({
      name: "Icon",
      render() {
        return h(IconifyIconOffline, {
          icon: normalizeOfflineIconName(trimmed),
          ...attrs,
        });
      },
    });
  } else if (typeof icon === "function" || typeof icon?.render === "function") {
    // SVG 函数组件
    return attrs ? h(icon, { ...attrs }) : icon;
  } else if (icon && typeof icon === "object") {
    return defineComponent({
      name: "OfflineIcon",
      render() {
        return h(IconifyIconOffline, {
          icon: icon,
          ...attrs,
        });
      },
    });
  } else {
    return defineComponent({
      name: "EmptyIcon",
      render: () => null,
    });
  }
}
