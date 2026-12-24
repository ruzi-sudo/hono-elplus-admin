import { isIP } from "node:net";
import type { Context } from "hono";
import {
  CLIENT_PUBLIC_IP_HEADER,
  IP_ADDRESS_CACHE_MAX_SIZE,
  IP_ADDRESS_CACHE_TTL_MS,
  IP_LOOKUP_BASE_URL,
  IP_LOOKUP_TIMEOUT_MS,
  MAX_TRUSTED_PROXY_HOPS,
} from "../common/constants";

const addressCache = new Map<string, { address: string; expiresAt: number }>();

type BunServerBindings = {
  requestIP?: (request: Request) => { address?: string } | null;
};

type IncomingBindings = {
  incoming?: { socket?: { remoteAddress?: string } };
};

function resolveRemoteAddress(c: Context): string {
  const env = c.env as (BunServerBindings & IncomingBindings) | undefined;
  if (typeof env?.requestIP === "function") {
    try {
      const bunIp = normalizeIp(env.requestIP(c.req.raw)?.address);
      if (bunIp) return bunIp;
    } catch {
      /* fallback safely */
    }
  }
  return normalizeIp(env?.incoming?.socket?.remoteAddress);
}

function normalizeIp(value: string | undefined): string {
  if (!value) return "";
  let ip = value.trim();
  if (ip.startsWith("[") && ip.endsWith("]")) ip = ip.slice(1, -1);
  const zoneIndex = ip.indexOf("%");
  if (zoneIndex >= 0) ip = ip.slice(0, zoneIndex);
  if (ip.toLowerCase().startsWith("::ffff:")) ip = ip.slice(7);
  return isIP(ip) ? ip : "";
}

function isLoopbackIp(ip: string): boolean {
  return ip === "127.0.0.1" || ip === "::1";
}

function isPrivateIpv4(ip: string): boolean {
  const octets = ip.split(".").map(Number);
  const [first, second] = octets;
  return (
    first === 0 ||
    first === 10 ||
    first === 127 ||
    (first === 100 && second >= 64 && second <= 127) ||
    (first === 169 && second === 254) ||
    (first === 172 && second >= 16 && second <= 31) ||
    (first === 192 && second === 0 && octets[2] === 0) ||
    (first === 192 && second === 0 && octets[2] === 2) ||
    (first === 192 && second === 168) ||
    (first === 198 && second >= 18 && second <= 19) ||
    (first === 198 && second === 51 && octets[2] === 100) ||
    (first === 203 && second === 0 && octets[2] === 113) ||
    first >= 224
  );
}

export function isPublicIp(value: string | undefined): boolean {
  const ip = normalizeIp(value);
  if (!ip) return false;
  if (isIP(ip) === 4) return !isPrivateIpv4(ip);

  const lower = ip.toLowerCase();
  return !(
    lower === "::" ||
    lower === "::1" ||
    lower.startsWith("fc") ||
    lower.startsWith("fd") ||
    lower.startsWith("fe8") ||
    lower.startsWith("fe9") ||
    lower.startsWith("fea") ||
    lower.startsWith("feb") ||
    lower.startsWith("ff") ||
    lower.startsWith("2001:db8:")
  );
}

export function resolveTrustedProxyHops(
  env: NodeJS.ProcessEnv = process.env,
): number {
  if (env.TRUST_PROXY !== "true") return 0;
  const raw = env.TRUST_PROXY_HOPS?.trim();
  if (!raw) return 1;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) return 1;
  return Math.min(parsed, MAX_TRUSTED_PROXY_HOPS);
}

/**
 * 从反向代理追加的 X-Forwarded-For 链条右侧提取真实客户端 IP。
 * 按受信任代理跳数（trustedHops）从右向左定位，防止客户端在左侧伪造任意 IP 绕过限流。
 */
export function resolveForwardedClientIp(
  xffHeader: string | undefined,
  trustedHops: number,
): string {
  if (!xffHeader || trustedHops <= 0) return "";
  const ips = xffHeader
    .split(",")
    .map((item) => normalizeIp(item))
    .filter(Boolean);
  if (ips.length === 0) return "";
  const targetIndex = Math.max(0, ips.length - trustedHops);
  return ips[targetIndex] || "";
}

function resolveTrustedProxyIp(c: Context, trustedHops: number): string {
  const forwardedIp = resolveForwardedClientIp(
    c.req.header("x-forwarded-for"),
    trustedHops,
  );
  if (forwardedIp) return forwardedIp;

  return (
    normalizeIp(c.req.header("cf-connecting-ip")) ||
    normalizeIp(c.req.header("true-client-ip")) ||
    normalizeIp(c.req.header("x-real-ip"))
  );
}

/**
 * 获取用于限流等安全决策的请求方 IP。
 *
 * 绝不信任客户端自报的 X-Client-Public-IP；仅在显式配置 TRUST_PROXY=true 时
 * 按 TRUST_PROXY_HOPS 从 X-Forwarded-For 右侧读取真实客户端 IP，否则严格使用对端连接 IP
 * （Bun 运行时通过 server.requestIP 读取，兼容 Node 测试环境的 socket.remoteAddress）。
 */
export function getRateLimitIp(c: Context): string {
  const trustedHops = resolveTrustedProxyHops();
  const remoteIp = resolveRemoteAddress(c);

  if (trustedHops > 0) {
    const proxyIp = resolveTrustedProxyIp(c, trustedHops);
    if (proxyIp) return proxyIp;
  }

  return remoteIp || "127.0.0.1";
}

/**
 * 获取请求方 IP（仅用于审计/归属地展示，切勿用于限流或访问控制决策）。
 *
 * 反向代理部署需显式设置 TRUST_PROXY=true（可配 TRUST_PROXY_HOPS）；
 * 仅本地开发且来源为本机回环（127.0.0.1 / ::1）时允许读取浏览器探测的 X-Client-Public-IP，
 * 避免生产/容器部署下被客户端伪造日志 IP 或触发无谓的外发归属地查询。
 */
export function getClientIp(c: Context): string {
  const trustedHops = resolveTrustedProxyHops();
  const remoteIp = resolveRemoteAddress(c);

  if (trustedHops > 0) {
    const proxyIp = resolveTrustedProxyIp(c, trustedHops);
    if (proxyIp) return proxyIp;
  } else {
    const isDevelopment = (process.env.NODE_ENV || "development") === "development";
    const publicIp = normalizeIp(c.req.header(CLIENT_PUBLIC_IP_HEADER));
    if (
      isDevelopment &&
      publicIp &&
      isPublicIp(publicIp) &&
      isLoopbackIp(remoteIp)
    ) {
      return publicIp;
    }
  }

  return remoteIp || "127.0.0.1";
}

/** 通过 HTTPS 查询公网 IP 归属地，并在进程内短暂缓存结果。 */
export async function lookupIpAddress(ip: string): Promise<string> {
  const normalizedIp = normalizeIp(ip);
  if (!isPublicIp(normalizedIp)) return "";

  const cached = addressCache.get(normalizedIp);
  if (cached && cached.expiresAt > Date.now()) return cached.address;

  try {
    const response = await fetch(
      `${IP_LOOKUP_BASE_URL}/${encodeURIComponent(normalizedIp)}`,
      { signal: AbortSignal.timeout(IP_LOOKUP_TIMEOUT_MS) },
    );
    if (!response.ok) return "";

    const data = (await response.json()) as {
      success?: boolean;
      country?: string;
      region?: string;
      city?: string;
    };
    const address = data.success
      ? [data.country, data.region, data.city].filter(Boolean).join("")
      : "";
    if (address) {
      if (addressCache.size >= IP_ADDRESS_CACHE_MAX_SIZE) {
        const now = Date.now();
        for (const [key, entry] of addressCache) {
          if (entry.expiresAt <= now) addressCache.delete(key);
        }
        if (addressCache.size >= IP_ADDRESS_CACHE_MAX_SIZE) {
          const oldestKey = addressCache.keys().next().value;
          if (oldestKey) addressCache.delete(oldestKey);
        }
      }
      addressCache.set(normalizedIp, {
        address,
        expiresAt: Date.now() + IP_ADDRESS_CACHE_TTL_MS,
      });
    }
    return address;
  } catch {
    return "";
  }
}
