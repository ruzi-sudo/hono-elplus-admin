import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import test from "node:test";

test("shutdown waits for in-flight requests before closing DB and handles repeated signals", async () => {
  const source = await readFile(new URL("../src/bootstrap.ts", import.meta.url), "utf8");
  for (const failure of [undefined, new Error("close failed")]) {
    const events: string[] = [];
    const signals = new Map<string, () => void>();
    let finishRequests!: (error?: Error) => void;
    const key = `openapiShutdown${crypto.randomUUID().replaceAll("-", "")}`;
    (globalThis as any)[key] = {
      process: {
        cwd: () => "/test",
        once: (signal: string, handler: () => void) => signals.set(signal, handler),
        exit: (code: number) => events.push(`exit:${code}`)
      },
      serve: () => ({
        close: (callback: (error?: Error) => void) => {
          events.push("stop-accepting");
          finishRequests = callback;
        }
      }),
      closePool: async () => {
        events.push("close-pool");
      },
      logEvent: (_service: string, event: string) => events.push(event)
    };
    try {
      const prelude = `
        const { process, serve, closePool, logEvent } = globalThis[${JSON.stringify(key)}];
        const path = { relative: () => '' }; const loadedEnvFile = undefined;
        const openapiEnv = { nodeEnv: 'test', apiKeys: [], port: 0 };
        const app = { fetch: () => {} }; const console = { log: () => {} };
      `;
      await import(
        `data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(prelude + source.replace(/^import[\s\S]*?;\r?\n/gm, ""))).toString("base64")}`
      );
      signals.get("SIGTERM")!();
      signals.get("SIGINT")!();
      assert.deepEqual(events, ["stop-accepting"]);
      finishRequests(failure);
      await new Promise(resolve => setImmediate(resolve));
      assert.deepEqual(
        events,
        failure
          ? ["stop-accepting", "shutdown.failed", "exit:1"]
          : ["stop-accepting", "close-pool", "exit:0"]
      );
    } finally {
      delete (globalThis as any)[key];
    }
  }
});
