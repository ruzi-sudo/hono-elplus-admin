import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import vue from "@vitejs/plugin-vue";
import { createI18n } from "vue-i18n";

function placeholders(ast: unknown) {
  const names: string[] = [];
  const visit = (node: unknown) => {
    if (!node || typeof node !== "object") return;
    const value = node as Record<string, unknown>;
    if (value.type === 4 && typeof value.key === "string") names.push(value.key);
    for (const child of Object.values(value)) visit(child);
  };
  visit(ast);
  return names.toSorted();
}

test("both UI catalogs have identical keys and interpolation parameters", async () => {
  // Use the application's installed YAML compiler, rather than a second test-only parser.
  const { default: vueI18n } = await import("@intlify/unplugin-vue-i18n/vite");
  const server = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("../../", import.meta.url)),
    plugins: [
      vue(),
      vueI18n({ include: [fileURLToPath(new URL("../../locales/**", import.meta.url))] })
    ],
    optimizeDeps: { noDiscovery: true },
    server: { middlewareMode: true, watch: null },
    appType: "custom"
  });
  try {
    const zh = (await server.ssrLoadModule("/locales/zh-CN.yaml")).default;
    const en = (await server.ssrLoadModule("/locales/en.yaml")).default;
    const flatten = (object: Record<string, unknown>, prefix = ""): Record<string, unknown> =>
      Object.fromEntries(
        Object.entries(object).flatMap(([key, value]) => {
          const path = prefix ? `${prefix}.${key}` : key;
          return value &&
            typeof value === "object" &&
            !("type" in value && typeof value.type === "number")
            ? Object.entries(flatten(value as Record<string, unknown>, path))
            : [[path, value]];
        })
      );
    const zhKeys = Object.keys(flatten(zh)).toSorted();
    assert.deepEqual(Object.keys(flatten(en)).toSorted(), zhKeys);
    assert.ok(zhKeys.length > 0);
    const zhMessages = flatten(zh);
    const enMessages = flatten(en);
    const sourceRoot = fileURLToPath(new URL("../../src/", import.meta.url));
    for (const entry of readdirSync(sourceRoot, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile() || !/\.(?:vue|tsx?)$/.test(entry.name)) continue;
      const path = join(entry.parentPath, entry.name);
      const source = readFileSync(path, "utf8");
      for (const match of source.matchAll(
        /\b(?:t|transformI18n|\$t)\(\s*["']([A-Za-z][\w-]*(?:\.[\w-]+)+)["']/g
      )) {
        assert.ok(Object.hasOwn(zhMessages, match[1]), `${path}: missing zh key ${match[1]}`);
        assert.ok(Object.hasOwn(enMessages, match[1]), `${path}: missing en key ${match[1]}`);
      }
    }
    const runtime = createI18n({ legacy: false, locale: "en", messages: { en, zh } });
    for (const key of zhKeys) {
      assert.deepEqual(placeholders(enMessages[key]), placeholders(zhMessages[key]), key);
      const params = Object.fromEntries(placeholders(enMessages[key]).map(name => [name, 7]));
      assert.notEqual(runtime.global.t(key, params), key, `${key} must resolve`);
    }
  } finally {
    await server.close();
  }
});
