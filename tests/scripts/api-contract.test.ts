import assert from "node:assert/strict";
import { test } from "node:test";
import {
  API_MESSAGES,
  apiEnvelope,
  apiLocale,
  apiMessage,
  BIZ_CODE,
  isDependencyUnavailable,
  logEvent,
  readLogBody,
  redactLog,
  validRequestId
} from "../../packages/shared/src/index.ts";

test("API locale negotiation respects quality and service defaults", () => {
  assert.equal(apiLocale("fr, en;q=0.7, zh-CN;q=0.9"), "zh");
  assert.equal(apiLocale("fr", "en"), "en");
  assert.equal(apiLocale("en;q=0, zh;q=0.2"), "zh");
});

test("numeric business codes translate reviewed text and bound interpolation", () => {
  assert.equal(
    apiMessage(BIZ_CODE.AUTH_PASSWORD_LENGTH, "en", { min: 6, max: 72 }),
    "Password must contain at least 6 characters and no more than 72 UTF-8 bytes"
  );
  assert.equal(apiMessage(999999, "en"), API_MESSAGES[BIZ_CODE.INTERNAL_ERROR][1]);
  const envelope = apiEnvelope(BIZ_CODE.SERVICE_UNAVAILABLE, "req-1", "en");
  assert.equal(envelope.requestId, "req-1");
  assert.equal("messageKey" in envelope, false);
});

test("request IDs and dependency classification reject unsafe or unrelated values", () => {
  assert.equal(validRequestId("req.A-1_2"), true);
  assert.equal(validRequestId("bad\nheader"), false);
  assert.equal(validRequestId("x".repeat(65)), false);
  assert.equal(isDependencyUnavailable({ code: "ECONNREFUSED" }), true);
  assert.equal(isDependencyUnavailable({ code: "ER_DUP_ENTRY" }), false);
});

test("log redaction handles nested spelling variants, URLs, bounds and raw errors", () => {
  assert.deepEqual(
    redactLog({ nested: { Refresh_Token: "secret" }, authorization: "Bearer token" }),
    {
      nested: { Refresh_Token: "[REDACTED]" },
      authorization: "[REDACTED]"
    }
  );
  assert.equal((redactLog("redis://user:secret@host/path") as string).includes("secret"), false);
  assert.equal(redactLog({ a: 1 }, 7), "[depth limit]");
  const original = console.log;
  let line = "";
  console.log = value => {
    line = value;
  };
  try {
    logEvent("test", "test.event", "info", { error: new Error("private text") });
  } finally {
    console.log = original;
  }
  assert.equal(line.includes("private text"), false);
});

test("audit body reader enforces actual byte limits and returns no partial secret", async () => {
  const oversized = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new TextEncoder().encode("secret body"));
      controller.close();
    }
  });
  assert.equal(await readLogBody(oversized, 4), "[body omitted: limit exceeded]");
});
