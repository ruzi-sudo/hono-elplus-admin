import vue from "@vitejs/plugin-vue";
import { pathResolve } from "./utils";
import svgLoader from "vite-svg-loader";
import Icons from "unplugin-icons/vite";
import type { PluginOption } from "vite";
import vueJsx from "@vitejs/plugin-vue-jsx";
import tailwindcss from "@tailwindcss/vite";
import { configCompressPlugin } from "./compress";
import removeNoMatch from "vite-plugin-router-warn";
import { visualizer } from "rollup-plugin-visualizer";
import removeConsole from "vite-plugin-remove-console";
import VueI18nPlugin from "@intlify/unplugin-vue-i18n/vite";
import { codeInspectorPlugin } from "code-inspector-plugin";

function isLocaleRelatedModuleId(id: string): boolean {
  const normalized = id.replace(/\\/g, "/");
  return (
    normalized.includes("virtual:intlify-i18n-") ||
    normalized.includes("/locales/") ||
    normalized.endsWith("/src/plugins/i18n.ts")
  );
}

function invalidateLocaleModules<N>(graph: {
  idToModuleMap: Map<string, N>;
  invalidateModule: (mod: N) => void;
}): boolean {
  let invalidated = false;
  for (const [id, mod] of graph.idToModuleMap) {
    if (isLocaleRelatedModuleId(id)) {
      graph.invalidateModule(mod);
      invalidated = true;
    }
  }
  return invalidated;
}

function localeYamlHmrPlugin(): PluginOption {
  return {
    name: "locale-yaml-hmr",
    apply: "serve",
    handleHotUpdate({ file, server }) {
      const normalized = file.replace(/\\/g, "/");
      if (!/\/locales\/[^/]+\.ya?ml$/i.test(normalized)) return;

      // @intlify/unplugin-vue-i18n virtualizes imported YAML files to
      // `virtual:intlify-i18n-*` on Vite 8 without invalidating them in HMR.
      let invalidated = invalidateLocaleModules(server.moduleGraph);
      if (server.environments) {
        for (const env of Object.values(server.environments)) {
          if (invalidateLocaleModules(env.moduleGraph)) {
            invalidated = true;
          }
        }
      }
      if (invalidated) {
        server.ws.send({ type: "full-reload", path: "*" });
        return [];
      }
    },
  };
}

export async function getPluginsList(
  VITE_COMPRESSION: ViteCompression,
): Promise<PluginOption[]> {
  const lifecycle = process.env.npm_lifecycle_event;
  return [
    tailwindcss(),
    vue({
      template: {
        compilerOptions: {
          isCustomElement: (tag) => tag === "deep-chat",
        },
      },
    }),
    // jsx、tsx语法支持
    vueJsx(),
    VueI18nPlugin({
      include: [pathResolve("../locales/**")],
    }),
    localeYamlHmrPlugin(),
    /**
     * 在页面上按住组合键时，鼠标在页面移动即会在 DOM 上出现遮罩层并显示相关信息，点击一下将自动打开 IDE 并将光标定位到元素对应的代码位置
     * Mac 默认组合键 Option + Shift
     * Windows 默认组合键 Alt + Shift
     * 更多用法看 https://inspector.fe-dev.cn/guide/start.html
     */
    codeInspectorPlugin({
      bundler: "vite",
      hideConsole: true,
    }),
    /**
     * 开发环境下移除非必要的vue-router动态路由警告No match found for location with path
     * 非必要具体看 https://github.com/vuejs/router/issues/521 和 https://github.com/vuejs/router/issues/359
     * vite-plugin-router-warn只在开发环境下启用，只处理vue-router文件并且只在服务启动或重启时运行一次，性能消耗可忽略不计
     */
    removeNoMatch(),
    // svg组件化支持
    svgLoader(),
    // 自动按需加载图标
    Icons({
      compiler: "vue3",
      scale: 1,
    }),
    configCompressPlugin(VITE_COMPRESSION),
    // 线上环境删除console
    removeConsole({ external: ["src/assets/iconfont/iconfont.js"] }),
    // 打包分析
    lifecycle === "report"
      ? visualizer({ open: true, brotliSize: true, filename: "report.html" })
      : (null as any),
  ];
}
