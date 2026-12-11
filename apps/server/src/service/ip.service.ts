import { logEvent } from "@hono-elplus-admin/shared";
import type { Context } from "hono";
import ipaddr from "ipaddr.js";
import { LRUCache } from "lru-cache";
import { env } from "../env";

const ADDRESS_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const addressCache = new LRUCache<string, string>({ max: 1000, ttl: ADDRESS_CACHE_TTL_MS });

type IncomingBindings = {
  incoming?: { socket?: { remoteAddress?: string } };
};

function normalizeIp(value: string | undefined): string {
  if (!value) return "";
  let ip = value.trim();
  if (ip.startsWith("[") && ip.endsWith("]")) ip = ip.slice(1, -1);
  const zoneIndex = ip.indexOf("%");
  if (zoneIndex >= 0) ip = ip.slice(0, zoneIndex);
  try {
    return ipaddr.process(ip).toString();
  } catch {
    return "";
  }
}

export function isPublicIp(value: string | undefined): boolean {
  const ip = normalizeIp(value);
  if (!ip) return false;
  try {
    return ipaddr.parse(ip).range() === "unicast";
  } catch {
    return false;
  }
}

function firstHeaderIp(value: string | undefined, publicOnly = false): string {
  return (
    value
      ?.split(",")
      .map(item => normalizeIp(item))
      .find(ip => ip && (!publicOnly || isPublicIp(ip))) || ""
  );
}

/**
 * 获取请求方 IP。
 *
 * Forwarded headers are accepted only when the deployment explicitly trusts its proxy.
 */
export function getClientIp(c: Context): string {
  const trustedProxy = env.TRUST_PROXY;
  const forwardedIp = firstHeaderIp(c.req.header("x-forwarded-for"));
  const forwardedPublicIp = firstHeaderIp(c.req.header("x-forwarded-for"), true);
  if (trustedProxy) {
    if (forwardedPublicIp) return forwardedPublicIp;
    if (forwardedIp) return forwardedIp;

    const proxyIp =
      normalizeIp(c.req.header("cf-connecting-ip")) ||
      normalizeIp(c.req.header("true-client-ip")) ||
      normalizeIp(c.req.header("x-real-ip"));
    if (proxyIp) return proxyIp;
  }

  const remoteIp = normalizeIp(
    (c.env as IncomingBindings | undefined)?.incoming?.socket?.remoteAddress
  );
  return remoteIp || "127.0.0.1";
}

/** 通过 HTTPS 查询公网 IP 归属地，并在进程内短暂缓存结果。 */
export async function lookupIpAddress(ip: string): Promise<string> {
  const normalizedIp = normalizeIp(ip);
  if (!env.ENABLE_IP_GEOLOCATION || !env.IP_GEOLOCATION_URL || !isPublicIp(normalizedIp)) return "";

  const cached = addressCache.get(normalizedIp);
  if (cached) return cached;

  try {
    const response = await fetch(
      `${env.IP_GEOLOCATION_URL.replace(/\/$/, "")}/${encodeURIComponent(normalizedIp)}`,
      {
        redirect: "error",
        signal: AbortSignal.timeout(3000)
      }
    );
    if (!response.ok) {
      logEvent("server", "auth.address_lookup_failed", "warn", { status: response.status });
      return "";
    }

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
      addressCache.set(normalizedIp, address);
    }
    return address;
  } catch {
    logEvent("server", "auth.address_lookup_failed", "warn");
    return "";
  }
}
