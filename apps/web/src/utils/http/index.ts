import Axios, {
  type AxiosInstance,
  type AxiosRequestConfig,
  type CustomParamsSerializer,
} from "axios";
import type {
  PureHttpError,
  RequestMethods,
  PureHttpResponse,
  PureHttpRequestConfig,
} from "./types.d";
import { stringify } from "qs";
import { message } from "@/utils/message";
import { $t, transformI18n } from "@/plugins/i18n";
import { getToken, formatToken } from "@/utils/auth";
import { useUserStoreHook } from "@/store/modules/user";
import { getCachedClientPublicIp } from "./public-ip";

// 相关配置请参考：www.axios-js.com/zh-cn/docs/#axios-request-config-1
const defaultConfig: AxiosRequestConfig = {
  // 请求超时时间
  timeout: 10000,
  withCredentials: true,
  headers: {
    Accept: "application/json, text/plain, */*",
    "Content-Type": "application/json",
    "X-Requested-With": "XMLHttpRequest",
  },
  // 数组格式参数序列化（https://github.com/axios/axios/issues/5142）
  paramsSerializer: {
    serialize: stringify as unknown as CustomParamsSerializer,
  },
};

class PureHttp {
  constructor() {
    this.httpInterceptorsRequest();
    this.httpInterceptorsResponse();
  }

  /** `token`过期后，暂存待执行的请求 */
  private static requests: Array<{
    onSuccess: (token: string) => void;
    onFailure: (error: unknown) => void;
  }> = [];

  /** 防止重复刷新`token` */
  private static isRefreshing = false;

  /** 初始化配置对象 */
  private static initConfig: PureHttpRequestConfig = {};

  /** 保存当前`Axios`实例对象 */
  private static axiosInstance: AxiosInstance = Axios.create(defaultConfig);

  private static redirectingToLogin = false;

  private static rejectPendingRequests(error: unknown) {
    const pending = PureHttp.requests.splice(0, PureHttp.requests.length);
    pending.forEach(({ onFailure }) => onFailure(error));
  }

  private static redirectToLogin(messageText?: string) {
    PureHttp.rejectPendingRequests(
      new Error(messageText || transformI18n($t("login.pureLoginExpired"))),
    );
    PureHttp.isRefreshing = false;
    if (PureHttp.redirectingToLogin) return;
    PureHttp.redirectingToLogin = true;
    useUserStoreHook().clearLoginState();
    message(messageText || transformI18n($t("login.pureLoginExpired")), {
      type: "warning",
    });
    window.setTimeout(() => {
      PureHttp.redirectingToLogin = false;
    }, 1000);
  }

  /** 重连原始请求 */
  private static retryOriginalRequest(config: PureHttpRequestConfig) {
    return new Promise((resolve, reject) => {
      PureHttp.requests.push({
        onSuccess: (token: string) => {
          config.headers = config.headers || {};
          config.headers["Authorization"] = formatToken(token);
          resolve(config);
        },
        onFailure: (error: unknown) => {
          reject(error);
        },
      });
    });
  }

  /** 请求拦截 */
  private httpInterceptorsRequest(): void {
    PureHttp.axiosInstance.interceptors.request.use(
      async (config: PureHttpRequestConfig): Promise<any> => {
        const publicIp = getCachedClientPublicIp();
        if (publicIp) {
          config.headers = config.headers || {};
          config.headers["X-Client-Public-IP"] = publicIp;
        }
        // 优先判断post/get等方法是否传入回调，否则执行初始化设置等回调
        if (typeof config.beforeRequestCallback === "function") {
          config.beforeRequestCallback(config);
          return config;
        }
        if (PureHttp.initConfig.beforeRequestCallback) {
          PureHttp.initConfig.beforeRequestCallback(config);
          return config;
        }
        /** 请求白名单，放置一些不需要`token`的接口（通过设置请求白名单，防止`token`过期后再请求造成的死循环问题） */
        const whiteList = [
          "/api/v1/auth/tokens",
          "/api/v1/auth/sessions",
          "/api/v1/auth/sessions/two-factor",
          "/api/v1/auth/registrations",
        ];
        return whiteList.some((url) => config.url.endsWith(url))
          ? config
          : new Promise((resolve, reject) => {
              const data = getToken();
              if (data) {
                const now = new Date().getTime();
                const expiresAt = Number(data.expires);
                const expired =
                  !data.accessToken ||
                  !Number.isFinite(expiresAt) ||
                  expiresAt - now <= 0;
                if (expired) {
                  if (!PureHttp.isRefreshing) {
                    PureHttp.isRefreshing = true;
                    // token过期刷新（刷新令牌由 HttpOnly Cookie 自动携带）
                    useUserStoreHook()
                      .handRefreshToken(
                        data.refreshToken
                          ? { refreshToken: data.refreshToken }
                          : {},
                      )
                      .then((res) => {
                        const token = res.data.accessToken;
                        const pending = PureHttp.requests.splice(
                          0,
                          PureHttp.requests.length,
                        );
                        pending.forEach(({ onSuccess }) => onSuccess(token));
                      })
                      .catch((err) => {
                        PureHttp.rejectPendingRequests(err);
                        const errMessage =
                          err &&
                          typeof err === "object" &&
                          "message" in err &&
                          typeof err.message === "string"
                            ? err.message
                            : undefined;
                        PureHttp.redirectToLogin(errMessage);
                      })
                      .finally(() => {
                        PureHttp.isRefreshing = false;
                      });
                  }
                  PureHttp.retryOriginalRequest(config)
                    .then(resolve)
                    .catch(reject);
                } else {
                  config.headers = config.headers || {};
                  config.headers["Authorization"] = formatToken(
                    data.accessToken,
                  );
                  resolve(config);
                }
              } else {
                resolve(config);
              }
            });
      },
      (error) => {
        return Promise.reject(error);
      },
    );
  }

  /** 响应拦截 */
  private httpInterceptorsResponse(): void {
    const instance = PureHttp.axiosInstance;
    instance.interceptors.response.use(
      (response: PureHttpResponse) => {
        const $config = response.config;
        // 优先判断post/get等方法是否传入回调，否则执行初始化设置等回调
        if (typeof $config.beforeResponseCallback === "function") {
          $config.beforeResponseCallback(response);
          return response.data;
        }
        if (PureHttp.initConfig.beforeResponseCallback) {
          PureHttp.initConfig.beforeResponseCallback(response);
          return response.data;
        }
        return response.data;
      },
      (error: PureHttpError) => {
        const $error = error;
        $error.isCancelRequest = Axios.isCancel($error);
        // 统一提取 RESTful 扁平 { code, message } 错误响应结构
        if ($error.response?.data) {
          const raw = $error.response.data as any;
          const isStructuredError =
            raw &&
            typeof raw === "object" &&
            typeof raw.code === "number" &&
            typeof raw.message === "string";
          const errorCode = isStructuredError
            ? raw.code
            : $error.response.status;
          const errorMessage = isStructuredError
            ? raw.message
            : typeof raw?.message === "string"
              ? raw.message
              : undefined;
          const requestUrl = $error.config?.url || "";
          const isSignInRequest =
            requestUrl.endsWith("/api/v1/auth/sessions") ||
            requestUrl.endsWith("/api/v1/auth/sessions/two-factor");
          const isSignOutRequest = requestUrl.endsWith(
            "/api/v1/auth/sessions/current",
          );
          if (
            !isSignInRequest &&
            !isSignOutRequest &&
            ($error.response.status === 401 || errorCode === 401)
          ) {
            PureHttp.redirectToLogin(errorMessage);
          }
          if (isStructuredError) {
            return Promise.reject({
              code: raw.code,
              message: raw.message,
              status: $error.response.status,
            });
          }
          return Promise.reject(raw);
        }
        // 所有的响应异常 区分来源为取消请求/非取消请求
        return Promise.reject($error);
      },
    );
  }

  /** 通用请求工具函数 */
  public request<T>(
    method: RequestMethods,
    url: string,
    param?: AxiosRequestConfig,
    axiosConfig?: PureHttpRequestConfig,
  ): Promise<T> {
    const config = {
      method,
      url,
      ...param,
      ...axiosConfig,
    } as PureHttpRequestConfig;

    // 单独处理自定义请求/响应回调
    return new Promise((resolve, reject) => {
      PureHttp.axiosInstance
        .request(config)
        .then((response: undefined) => {
          resolve(response);
        })
        .catch((error) => {
          reject(error);
        });
    });
  }

  /** 单独抽离的`post`工具函数 */
  public post<T, P>(
    url: string,
    params?: AxiosRequestConfig<P>,
    config?: PureHttpRequestConfig,
  ): Promise<T> {
    return this.request<T>("post", url, params, config);
  }

  /** 单独抽离的`get`工具函数 */
  public get<T, P>(
    url: string,
    params?: AxiosRequestConfig<P>,
    config?: PureHttpRequestConfig,
  ): Promise<T> {
    return this.request<T>("get", url, params, config);
  }
}

export const http = new PureHttp();
