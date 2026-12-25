import type { Context } from "hono";
import { MAX_TRUSTED_PROXY_HOPS } from "../common/constants";
import { normalizeIpString } from "../common/signature";

type BunServerBindings = {
  requestIP?: (request: Request) => { address?: string } | null;
};

type IncomingBindings = {
  incoming?: { socket?: { remoteAddress?: string } };
};

export function resolveTrustedProxyHops(
  env: NodeJS.ProcessEnv = process.env,
): number {
  if (env.OPEN_API_TRUST_PROXY?.trim().toLowerCase() !== "true") return 0;
  const raw = env.OPEN_API_TRUST_PROXY_HOPS?.trim();
  if (!raw) return 1;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) return 1;
  return Math.min(parsed, MAX_TRUSTED_PROXY_HOPS);
}

/**
 * 从反向代理链条右侧按受信任跳数提取真实客户端 IP，防止客户端左侧伪造 X-Forwarded-For 绕过限流或白名单。
 */
export function resolveForwardedClientIp(
  xffHeader: string | undefined,
  trustedHops: number,
): string {
  if (!xffHeader || trustedHops <= 0) return "";
  const ips = xffHeader
    .split(",")
    .map((item) => normalizeIpString(item))
    .filter(Boolean);
  if (ips.length === 0) return "";
  const targetIndex = Math.max(0, ips.length - trustedHops);
  return ips[targetIndex] || "";
}

function resolvePeerAddress(c: Context): string {
  const env = c.env as (BunServerBindings & IncomingBindings) | undefined;
  if (typeof env?.requestIP === "function") {
    try {
      const bunIp = normalizeIpString(env.requestIP(c.req.raw)?.address);
      if (bunIp) return bunIp;
    } catch {
      /* fallback safely */
    }
  }
  return normalizeIpString(env?.incoming?.socket?.remoteAddress);
}

/**
 * 提取用于限流与 IP 白名单判定的可信客户端来源 IP。
 */
export function getTrustedClientIp(
  c: Context,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const trustedHops = resolveTrustedProxyHops(env);
  if (trustedHops > 0) {
    const forwardedIp = resolveForwardedClientIp(
      c.req.header("x-forwarded-for"),
      trustedHops,
    );
    if (forwardedIp) return forwardedIp;

    const singleHeaderIp =
      normalizeIpString(c.req.header("cf-connecting-ip")) ||
      normalizeIpString(c.req.header("true-client-ip")) ||
      normalizeIpString(c.req.header("x-real-ip"));
    if (singleHeaderIp) return singleHeaderIp;
  }

  return resolvePeerAddress(c) || "127.0.0.1";
}
