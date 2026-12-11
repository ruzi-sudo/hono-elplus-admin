import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

test("readiness timeout does not enqueue duplicate dependency work and recovers", async () => {
  let probes = 0;
  let finish: (() => void) | undefined;
  let ready = false;
  const key = `readiness${crypto.randomUUID().replaceAll("-", "")}`;
  (globalThis as any)[key] = {
    probeDatabase: () => {
      probes++;
      return ready
        ? Promise.resolve()
        : new Promise<void>(resolve => {
            finish = resolve;
          });
    },
    getRedisClient: async () => ({ ping: async () => "PONG" })
  };
  try {
    const source = await readFile(
      new URL("../../src/service/readiness.service.ts", import.meta.url),
      "utf8"
    );
    const prelude = `
      const { probeDatabase, getRedisClient } = globalThis[${JSON.stringify(key)}];
      class ServiceUnavailableException extends Error {}
      const setTimeout = callback => globalThis.setTimeout(callback, 5);
    `;
    const { checkReadiness } = await import(
      `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(prelude + source.replace(/^import[^;]*;\r?\n/gm, ""))).toString("base64")}`
    );
    await assert.rejects(checkReadiness());
    await assert.rejects(checkReadiness());
    assert.equal(probes, 1);
    ready = true;
    finish!();
    await checkReadiness();
    await checkReadiness();
    assert.equal(probes, 2);
  } finally {
    delete (globalThis as any)[key];
  }
});
