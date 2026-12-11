import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, stripTypeScriptTypes } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";

const require = createRequire(import.meta.url);

function harness(enabled: boolean, fail = false) {
  const source = readFileSync(new URL("../../src/service/ip.service.ts", import.meta.url), "utf8")
    .replace(/^import type .*;\r?\n/gm, "")
    .replace(/^import .*;\r?\n/gm, "")
    .replace(/^export /gm, "");
  const calls: { url: string; options: RequestInit }[] = [];
  const context = runInNewContext(stripTypeScriptTypes(source) + "\n({ lookupIpAddress });", {
    ipaddr: require("ipaddr.js"),
    LRUCache: require("lru-cache").LRUCache,
    env: { ENABLE_IP_GEOLOCATION: enabled, IP_GEOLOCATION_URL: "https://geo.example/" },
    AbortSignal,
    logEvent: () => {},
    fetch: async (url: string, options: RequestInit) => {
      calls.push({ url, options });
      if (fail) throw new Error("provider unavailable");
      return { ok: true, json: async () => ({ success: true, country: "Country" }) };
    }
  });
  return { ...context, calls };
}

test("IP lookup is disabled without any outbound request", async () => {
  const { lookupIpAddress, calls } = harness(false);
  assert.equal(await lookupIpAddress("8.8.8.8"), "");
  assert.equal(calls.length, 0);
});

test("enabled IP lookup uses the configured provider, rejects private IPs and forbids redirects", async () => {
  const { lookupIpAddress, calls } = harness(true);
  assert.equal(await lookupIpAddress("127.0.0.1"), "");
  assert.equal(calls.length, 0);
  assert.equal(await lookupIpAddress("8.8.8.8"), "Country");
  assert.equal(calls[0].url, "https://geo.example/8.8.8.8");
  assert.equal(calls[0].options.redirect, "error");
  assert.equal(await lookupIpAddress("8.8.8.8"), "Country");
  assert.equal(calls.length, 1);
});

test("provider failure returns an empty address rather than rejecting login enrichment", async () => {
  const { lookupIpAddress } = harness(true, true);
  assert.equal(await lookupIpAddress("8.8.8.8"), "");
});
