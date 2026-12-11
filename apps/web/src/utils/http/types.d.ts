import type { Method, AxiosError, AxiosResponse, AxiosRequestConfig } from "axios";

export type RequestMethods = Extract<
  Method,
  "get" | "post" | "put" | "delete" | "patch" | "option" | "head"
>;

export interface PureHttpError extends AxiosError {
  isCancelRequest?: boolean;
}

export interface PureHttpResponse extends AxiosResponse {
  config: PureHttpRequestConfig;
}

export type PureHttpRequestConfig = AxiosRequestConfig;

export default class PureHttp {
  request<T>(
    method: RequestMethods,
    url: string,
    param?: AxiosRequestConfig,
    axiosConfig?: PureHttpRequestConfig
  ): Promise<T>;
  post<T, P>(url: string, params?: P, config?: PureHttpRequestConfig): Promise<T>;
  get<T, P>(url: string, params?: P, config?: PureHttpRequestConfig): Promise<T>;
}
