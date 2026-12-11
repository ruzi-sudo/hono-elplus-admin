import type { App } from "vue";
import ElementPlus from "element-plus";

/** Register the official full plugin; locale remains owned by App's ConfigProvider. */
export function useElementPlus(app: App) {
  app.use(ElementPlus);
}
