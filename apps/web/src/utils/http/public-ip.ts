let cachedPublicIp = "";
let publicIpPromise: Promise<string> | undefined;

/** 后台预取浏览器所在网络的公网 IP（仅开发环境用于审计日志展示，绝不阻塞业务请求）。 */
export function prefetchClientPublicIp(): Promise<string> {
  if (!import.meta.env.DEV) {
    return Promise.resolve("");
  }
  publicIpPromise ??= fetch("https://api.ipify.org?format=json", {
    signal: AbortSignal.timeout(1500),
  })
    .then(async (response) => {
      if (!response.ok) return "";
      const data = (await response.json()) as { ip?: unknown };
      const ip = typeof data.ip === "string" ? data.ip.trim() : "";
      cachedPublicIp = ip;
      return ip;
    })
    .catch(() => "");

  return publicIpPromise;
}

/** 同步读取已缓存的公网 IP，尚未探测时仅在后台异步触发预取。 */
export function getCachedClientPublicIp(): string {
  if (import.meta.env.DEV && !publicIpPromise) {
    void prefetchClientPublicIp();
  }
  return cachedPublicIp;
}

/** 获取浏览器所在网络的公网 IP；失败时交给服务端使用直连/代理地址。 */
export function getClientPublicIp(): Promise<string> {
  return prefetchClientPublicIp();
}
