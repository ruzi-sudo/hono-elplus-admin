import Axios, {
  type AxiosInstance,
  type AxiosRequestConfig,
  type CustomParamsSerializer
} from "axios";
import type {
  PureHttpError,
  RequestMethods,
  PureHttpResponse,
  PureHttpRequestConfig
} from "./types.d";
import { stringify } from "qs";
import { message } from "@/utils/message";
import { $t, transformI18n } from "@/plugins/i18n";
import { getToken, formatToken, parseExpiration } from "@/utils/auth";
import { useUserStoreHook } from "@/store/modules/user";
import { apiLocale, apiMessage, BIZ_CODE, type MessageParams } from "@hono-elplus-admin/shared/api";
import { responsiveStorageNameSpace } from "@/config";
import { storageLocal } from "@pureadmin/utils";

// 相关配置请参考：www.axios-js.com/zh-cn/docs/#axios-request-config-1
const defaultConfig: AxiosRequestConfig = {
  // 请求超时时间
  timeout: 10000,
  headers: {
    Accept: "application/json, text/plain, */*",
    "Content-Type": "application/json"
  },
  // 数组格式参数序列化（https://github.com/axios/axios/issues/5142）
  paramsSerializer: {
    serialize: stringify as unknown as CustomParamsSerializer
  }
};

class PureHttp {
  constructor() {
    this.httpInterceptorsRequest();
    this.httpInterceptorsResponse();
  }

  /** `token`过期后，暂存待执行的请求 */
  private static requests: Array<{
    resolve: (config: PureHttpRequestConfig) => void;
    reject: (error: unknown) => void;
    config: PureHttpRequestConfig;
  }> = [];

  /** 防止重复刷新`token` */
  private static isRefreshing = false;

  /** 保存当前`Axios`实例对象 */
  private static axiosInstance: AxiosInstance = Axios.create(defaultConfig);

  private static redirectingToLogin = false;

  private static redirectToLogin(messageText?: string) {
    if (PureHttp.redirectingToLogin) return;
    PureHttp.redirectingToLogin = true;
    PureHttp.requests.splice(0).forEach(({ reject }) => reject(new Error("Session expired")));
    PureHttp.isRefreshing = false;
    useUserStoreHook().clearLoginState();
    message(messageText || transformI18n($t("login.pureLoginExpired")), {
      type: "warning"
    });
    window.setTimeout(() => {
      PureHttp.redirectingToLogin = false;
    }, 1000);
  }

  /** 重连原始请求 */
  private static retryOriginalRequest(config: PureHttpRequestConfig) {
    return new Promise((resolve, reject) => {
      PureHttp.requests.push({ resolve, reject, config });
    });
  }

  /** 请求拦截 */
  private httpInterceptorsRequest(): void {
    PureHttp.axiosInstance.interceptors.request.use(
      async (config: PureHttpRequestConfig): Promise<any> => {
        const currentLocale = apiLocale(
          storageLocal().getItem<{ locale: string }>(`${responsiveStorageNameSpace()}locale`)
            ?.locale ?? "zh"
        );
        config.headers = config.headers || {};
        config.headers["Accept-Language"] = currentLocale;
        /** 请求白名单，放置一些不需要`token`的接口（通过设置请求白名单，防止`token`过期后再请求造成的死循环问题） */
        const whiteList = ["/api/refresh-token", "/api/login"];
        if (whiteList.some(url => config.url.endsWith(url))) return config;
        const data = getToken();
        if (!data) return config;
        const expiration = parseExpiration(data.expires);
        if (Number.isFinite(expiration) && expiration > Date.now()) {
          config.headers["Authorization"] = formatToken(data.accessToken);
          return config;
        }
        const pending = PureHttp.retryOriginalRequest(config);
        if (!PureHttp.isRefreshing) {
          PureHttp.isRefreshing = true;
          useUserStoreHook()
            .handRefreshToken({ refreshToken: data.refreshToken })
            .then(res => {
              const token = res.data.accessToken;
              PureHttp.isRefreshing = false;
              PureHttp.requests.splice(0).forEach(({ resolve, config: queuedConfig }) => {
                queuedConfig.headers["Authorization"] = formatToken(token);
                resolve(queuedConfig);
              });
            })
            .catch(err => {
              PureHttp.isRefreshing = false;
              PureHttp.requests.splice(0).forEach(({ reject }) => reject(err));
            });
        }
        return pending;
      },
      error => {
        return Promise.reject(error);
      }
    );
  }

  /** 响应拦截 */
  private httpInterceptorsResponse(): void {
    const instance = PureHttp.axiosInstance;
    instance.interceptors.response.use(
      (response: PureHttpResponse) => response.data,
      (error: PureHttpError) => {
        const $error = error;
        $error.isCancelRequest = Axios.isCancel($error);
        if ($error.isCancelRequest) return Promise.reject($error);
        if ($error.response?.status === 401) {
          PureHttp.redirectToLogin();
        }
        // Only structured API failures are public; proxy HTML and driver text are not messages.
        if (
          $error.response?.data &&
          typeof $error.response.data === "object" &&
          typeof ($error.response.data as { code?: unknown }).code === "number" &&
          typeof ($error.response.data as { msg?: unknown }).msg === "string"
        ) {
          const data = $error.response.data as any;
          const locale = apiLocale(
            storageLocal().getItem<{ locale: string }>(`${responsiveStorageNameSpace()}locale`)
              ?.locale ?? "zh"
          );
          const params: MessageParams = {};
          if (data.msgParams && typeof data.msgParams === "object") {
            for (const [name, value] of Object.entries(data.msgParams)) {
              if (typeof value === "string" || typeof value === "number") params[name] = value;
            }
          }
          data.msg = apiMessage(data.code, locale, params);
          return Promise.reject(data);
        }
        // 所有的响应异常 区分来源为取消请求/非取消请求
        const locale = apiLocale(
          storageLocal().getItem<{ locale: string }>(`${responsiveStorageNameSpace()}locale`)
            ?.locale ?? "zh"
        );
        const timedOut = $error.code === "ECONNABORTED" || $error.code === "ETIMEDOUT";
        const status = $error.response?.status ?? (timedOut ? 408 : 503);
        const code = !$error.response
          ? timedOut
            ? BIZ_CODE.REQUEST_TIMEOUT
            : BIZ_CODE.NETWORK_ERROR
          : status;
        return Promise.reject({
          code,
          msg: apiMessage(code, locale),
          data: null,
          requestId: $error.response?.headers?.["x-request-id"]
        });
      }
    );
  }

  /** 通用请求工具函数 */
  public request<T>(
    method: RequestMethods,
    url: string,
    param?: AxiosRequestConfig,
    axiosConfig?: PureHttpRequestConfig
  ): Promise<T> {
    const config = {
      method,
      url,
      ...param,
      ...axiosConfig
    } as PureHttpRequestConfig;

    return PureHttp.axiosInstance.request<unknown, T>(config) as Promise<T>;
  }

  /** 单独抽离的`post`工具函数 */
  public post<T, P>(
    url: string,
    params?: AxiosRequestConfig<P>,
    config?: PureHttpRequestConfig
  ): Promise<T> {
    return this.request<T>("post", url, params, config);
  }

  /** 单独抽离的`get`工具函数 */
  public get<T, P>(
    url: string,
    params?: AxiosRequestConfig<P>,
    config?: PureHttpRequestConfig
  ): Promise<T> {
    return this.request<T>("get", url, params, config);
  }
}

export const http = new PureHttp();
