import { getPluginsList } from "./build/plugins";
import { include, exclude } from "./build/optimize";
import { type UserConfigExport, type ConfigEnv, loadEnv } from "vite";
import {
  root,
  alias,
  wrapperEnv,
  pathResolve,
  __APP_INFO__,
} from "./build/utils";

export default async ({ mode }: ConfigEnv): Promise<UserConfigExport> => {
  const envDir = pathResolve("../..", import.meta.url);
  const { PORT = "8080", ...viteEnv } = loadEnv(
    mode === "development" ? "dev" : mode,
    envDir,
    ["VITE_", "PORT"],
  );
  const { VITE_PORT, VITE_COMPRESSION, VITE_PUBLIC_PATH } = wrapperEnv(viteEnv);
  const base =
    !VITE_PUBLIC_PATH || VITE_PUBLIC_PATH === "." || VITE_PUBLIC_PATH === "./"
      ? "/"
      : VITE_PUBLIC_PATH;
  return {
    base,
    root,
    resolve: {
      alias,
    },
    // 服务端渲染
    server: {
      // 端口号
      port: VITE_PORT,
      strictPort: true,
      host: "0.0.0.0",
      // 本地跨域代理 https://cn.vitejs.dev/config/server-options.html#server-proxy
      proxy: {
        "/api": {
          target: `http://127.0.0.1:${PORT}`,
          // 保留原始 Host 头（如 localhost:8849 或局域网/虚拟网卡 IP:8849），让后端 CSRF 来源校验能识别同源代理请求
          changeOrigin: false,
        },
      },
      // 预热文件以提前转换和缓存结果，降低启动期间的初始页面加载时长并防止转换瀑布
      warmup: {
        clientFiles: [
          "./index.html",
          "./src/main.ts",
          "./src/views/login/index.vue",
          "./src/layout/index.vue",
          "./src/components/ReIcon/src/offlineIcon.ts",
          "./src/views/welcome/index.vue",
          "./src/views/system/**/index.vue",
          "./src/views/monitor/**/index.vue",
        ],
      },
    },
    plugins: await getPluginsList(VITE_COMPRESSION),
    // https://cn.vitejs.dev/config/dep-optimization-options.html#dep-optimization-options
    optimizeDeps: {
      include,
      exclude,
    },
    build: {
      // https://cn.vitejs.dev/guide/build.html#browser-compatibility
      target: "es2015",
      sourcemap: false,
      // 消除打包大小超过500kb警告
      chunkSizeWarningLimit: 4000,
      rolldownOptions: {
        input: {
          index: pathResolve("./index.html", import.meta.url),
        },
        // 静态资源分类打包
        output: {
          chunkFileNames: "static/js/[name]-[hash].js",
          entryFileNames: "static/js/[name]-[hash].js",
          assetFileNames: "static/[ext]/[name]-[hash].[ext]",
        },
        checks: {
          pluginTimings: false,
          toleratedTransform: false,
        },
      },
    },
    define: {
      __INTLIFY_PROD_DEVTOOLS__: false,
      __APP_INFO__: JSON.stringify(__APP_INFO__),
    },
  };
};
