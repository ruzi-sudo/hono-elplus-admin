import { h, defineComponent, type PropType } from "vue";
import { Icon as IconifyIcon, addIcon } from "@iconify/vue/dist/offline";
import type { IconifyIcon as IconifyIconData } from "@iconify/types";

// Iconify Icon在Vue里本地使用（用于内网环境）
export default defineComponent({
  name: "IconifyIconOffline",
  components: { IconifyIcon },
  props: {
    icon: {
      type: [String, Object] as PropType<string | IconifyIconData>,
      default: null
    }
  },
  render() {
    if (typeof this.icon === "object" && this.icon !== null) {
      const iconName = this.$attrs.name;
      if (typeof iconName === "string") addIcon(iconName, this.icon);
    }
    const attrs = this.$attrs;
    if (typeof this.icon === "string") {
      return h(
        IconifyIcon,
        {
          icon: this.icon,
          "aria-hidden": false,
          style: attrs?.style
            ? Object.assign(attrs.style, { outline: "none" })
            : { outline: "none" },
          ...attrs
        },
        {
          default: () => []
        }
      );
    } else {
      return h(
        this.icon,
        {
          "aria-hidden": false,
          style: attrs?.style
            ? Object.assign(attrs.style, { outline: "none" })
            : { outline: "none" },
          ...attrs
        },
        {
          default: () => []
        }
      );
    }
  }
});
