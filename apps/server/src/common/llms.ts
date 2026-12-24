import type { Context } from "hono";
import { resolveTrustedProxyHops } from "../service/ip.service";
import {
  API_BASE_PATH,
  DOCS_COOKIE_PATH,
  LLMS_PUBLIC_PATHS,
} from "./constants";
import { resolveForwardedProto } from "./csrf";

const HTTP_METHODS = [
  "get",
  "post",
  "put",
  "patch",
  "delete",
  "head",
  "options",
] as const;

const MAX_SCHEMA_DEPTH = 4;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function escapeTableCell(value: string): string {
  return value.replaceAll("|", "\\|").replace(/\r?\n/g, " ").trim();
}

/**
 * 将字段 description 中内联的 `| 参数 | 描述 |` 枚举 Markdown 表格展平为单行说明，
 * 避免写入 `llms.txt` 外层字段表时出现破损的嵌套表格语法。
 */
export function flattenInlineEnumTable(value: string): string {
  const lines = value.split(/\r?\n/);
  const tableStart = lines.findIndex((line) =>
    /^\|\s*参数\s*\|\s*描述\s*\|/.test(line.trim()),
  );
  if (tableStart < 0) return value.trim();

  const prefix = lines.slice(0, tableStart).join(" ").trim();
  const entries: string[] = [];
  for (let i = tableStart + 2; i < lines.length; i += 1) {
    const match = lines[i].trim().match(/^\|\s*(.+?)\s*\|\s*(.+?)\s*\|$/);
    if (!match) break;
    entries.push(`${match[1]}: ${match[2]}`);
  }
  if (entries.length === 0) return value.trim();
  return prefix ? `${prefix}（${entries.join(" / ")}）` : entries.join(" / ");
}

function resolveForwardedHost(
  forwardedHostHeader: string | undefined,
  trustedHops: number,
): string | undefined {
  if (!forwardedHostHeader || trustedHops <= 0) return undefined;
  const hosts = forwardedHostHeader
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  if (hosts.length === 0) return undefined;
  const targetIndex = Math.max(0, hosts.length - trustedHops);
  return hosts[targetIndex];
}

/**
 * 解析当前请求的外部访问 Origin，用于在 `llms.txt` 中输出可直接访问的绝对链接。
 * 仅在 `TRUST_PROXY=true` 时采信 `X-Forwarded-Proto` / `X-Forwarded-Host`，防止伪造链接。
 */
export function resolveRequestOrigin(
  c: Context,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const trustedHops = resolveTrustedProxyHops(env);
  let fallbackProtocol = "http";
  let fallbackHost = "";

  try {
    const parsedUrl = new URL(c.req.url);
    fallbackProtocol = parsedUrl.protocol.replace(":", "") || "http";
    fallbackHost = parsedUrl.host;
  } catch {
    /* ignore malformed url */
  }

  const forwardedProto = resolveForwardedProto(
    c.req.header("x-forwarded-proto"),
    trustedHops,
  );
  const forwardedHost = resolveForwardedHost(
    c.req.header("x-forwarded-host"),
    trustedHops,
  );
  const hostHeader = c.req.header("host")?.trim() || "";

  const proto = forwardedProto || fallbackProtocol;
  const host = forwardedHost || hostHeader || fallbackHost;
  if (!host) return "";
  try {
    return new URL(`${proto}://${host}`).origin;
  } catch {
    return "";
  }
}

function resolveSchemaRef(
  rawSchema: unknown,
  doc: Record<string, unknown>,
  seen = new Set<string>(),
): Record<string, unknown> | null {
  if (!isRecord(rawSchema)) return null;
  if (typeof rawSchema.$ref === "string") {
    const ref = rawSchema.$ref;
    if (seen.has(ref) || !ref.startsWith("#/components/schemas/")) {
      return null;
    }
    const name = ref.slice("#/components/schemas/".length);
    const components = isRecord(doc.components) ? doc.components : null;
    const schemas = components && isRecord(components.schemas) ? components.schemas : null;
    const target = schemas ? schemas[name] : null;
    if (!isRecord(target)) return null;
    const next = new Set(seen);
    next.add(ref);
    const resolved = resolveSchemaRef(target, doc, next);
    if (!resolved) return null;
    const { $ref: _ignored, ...rest } = rawSchema;
    return { ...resolved, ...rest };
  }
  return rawSchema;
}

function formatSchemaType(
  rawSchema: unknown,
  doc: Record<string, unknown>,
): string {
  const schema = resolveSchemaRef(rawSchema, doc);
  if (!schema) return "unknown";
  if (Array.isArray(schema.anyOf) && schema.anyOf.length > 0) {
    return schema.anyOf.map((item) => formatSchemaType(item, doc)).join(" | ");
  }
  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
    return schema.oneOf.map((item) => formatSchemaType(item, doc)).join(" | ");
  }
  if (Array.isArray(schema.type)) {
    return schema.type.join(" | ");
  }
  if (schema.type === "array") {
    const itemType = formatSchemaType(schema.items, doc);
    return `${itemType}[]`;
  }
  if (typeof schema.type === "string") {
    return schema.format ? `${schema.type}(${String(schema.format)})` : schema.type;
  }
  return "object";
}

interface FieldRow {
  path: string;
  type: string;
  required: boolean;
  description: string;
}

function collectSchemaFields(
  rawSchema: unknown,
  doc: Record<string, unknown>,
  prefix = "",
  depth = 0,
  seen = new Set<string>(),
): FieldRow[] {
  if (depth > MAX_SCHEMA_DEPTH) return [];
  const schema = resolveSchemaRef(rawSchema, doc, seen);
  if (!schema) return [];

  if (schema.type === "array" && schema.items) {
    return collectSchemaFields(
      schema.items,
      doc,
      prefix ? `${prefix}[]` : "[]",
      depth + 1,
      seen,
    );
  }

  if (!isRecord(schema.properties)) return [];

  const requiredSet = new Set(
    Array.isArray(schema.required)
      ? schema.required.filter((item): item is string => typeof item === "string")
      : [],
  );

  const rows: FieldRow[] = [];
  for (const [key, propRaw] of Object.entries(schema.properties)) {
    const prop = resolveSchemaRef(propRaw, doc, seen);
    if (!prop) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    const rawDesc = typeof prop.description === "string" ? prop.description : "";
    rows.push({
      path,
      type: formatSchemaType(prop, doc),
      required: requiredSet.has(key),
      description: flattenInlineEnumTable(rawDesc),
    });

    if (isRecord(prop.properties)) {
      rows.push(...collectSchemaFields(prop, doc, path, depth + 1, seen));
    } else if (prop.type === "array" && prop.items) {
      const resolvedItem = resolveSchemaRef(prop.items, doc, seen);
      if (resolvedItem && isRecord(resolvedItem.properties)) {
        rows.push(
          ...collectSchemaFields(resolvedItem, doc, `${path}[]`, depth + 1, seen),
        );
      }
    }
  }
  return rows;
}

function synthesizeExample(
  rawSchema: unknown,
  doc: Record<string, unknown>,
  depth = 0,
): unknown {
  if (depth > MAX_SCHEMA_DEPTH) return undefined;
  const schema = resolveSchemaRef(rawSchema, doc);
  if (!schema) return undefined;
  if (schema.example !== undefined) return schema.example;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];
  if (schema.type === "array") {
    const item = synthesizeExample(schema.items, doc, depth + 1);
    return item === undefined ? [] : [item];
  }
  if (isRecord(schema.properties)) {
    const result: Record<string, unknown> = {};
    for (const [key, prop] of Object.entries(schema.properties)) {
      const value = synthesizeExample(prop, doc, depth + 1);
      if (value !== undefined) result[key] = value;
    }
    return Object.keys(result).length > 0 ? result : undefined;
  }
  return undefined;
}

function extractMediaExample(
  media: Record<string, unknown>,
  doc: Record<string, unknown>,
): unknown {
  if (media.example !== undefined) return media.example;
  if (isRecord(media.examples)) {
    for (const entry of Object.values(media.examples)) {
      if (isRecord(entry) && entry.value !== undefined) {
        return entry.value;
      }
    }
  }
  return synthesizeExample(media.schema, doc);
}

function renderFieldTable(rows: FieldRow[]): string {
  if (rows.length === 0) return "";
  const lines = [
    "| 字段 | 类型 | 必填 | 说明 |",
    "| --- | --- | --- | --- |",
  ];
  for (const row of rows) {
    lines.push(
      `| \`${escapeTableCell(row.path)}\` | \`${escapeTableCell(row.type)}\` | ${row.required ? "是" : "否"} | ${escapeTableCell(row.description)} |`,
    );
  }
  return lines.join("\n");
}

function renderParamTable(
  title: string,
  params: Array<Record<string, unknown>>,
  doc: Record<string, unknown>,
): string {
  if (params.length === 0) return "";
  const lines = [
    `**${title}**`,
    "",
    "| 参数 | 类型 | 必填 | 说明 |",
    "| --- | --- | --- | --- |",
  ];
  for (const param of params) {
    const name = typeof param.name === "string" ? param.name : "";
    const resolvedParamSchema = resolveSchemaRef(param.schema, doc);
    const type = formatSchemaType(param.schema, doc);
    const required = Boolean(param.required);
    const rawDesc =
      typeof param.description === "string" && param.description.trim()
        ? param.description
        : typeof resolvedParamSchema?.description === "string"
          ? resolvedParamSchema.description
          : "";
    lines.push(
      `| \`${escapeTableCell(name)}\` | \`${escapeTableCell(type)}\` | ${required ? "是" : "否"} | ${escapeTableCell(flattenInlineEnumTable(rawDesc))} |`,
    );
  }
  return lines.join("\n");
}

function formatOverviewForLlms(description: string): string {
  return description
    .trim()
    .replace(/^#\s+/gm, "## ");
}

function toAbsoluteLink(path: string, baseUrl: string): string {
  if (!baseUrl) return path;
  return `${baseUrl.replace(/\/+$/, "")}${path}`;
}

const cachedLlmsBodyByDocument = new WeakMap<
  Record<string, unknown>,
  string
>();

function buildLlmsStaticBody(document: Record<string, unknown>): string {
  const cached = cachedLlmsBodyByDocument.get(document);
  if (cached !== undefined) {
    return cached;
  }

  const info = isRecord(document.info) ? document.info : {};
  const infoDescription =
    typeof info.description === "string" ? info.description.trim() : "";

  const sections: string[] = [];

  if (infoDescription) {
    sections.push(formatOverviewForLlms(infoDescription));
  }

  const tags = Array.isArray(document.tags)
    ? document.tags.filter(isRecord)
    : [];
  const docTagNames = new Set<string>();
  for (const tag of tags) {
    const name = typeof tag.name === "string" ? tag.name : "";
    const description =
      typeof tag.description === "string" ? tag.description.trim() : "";
    if (!name || !description) continue;
    docTagNames.add(name);
    if (name === "llms.txt") continue;
    sections.push(`## ${name}\n\n${description}`);
  }

  // Group operations by primary tag following declared tag order
  const operationsByTag = new Map<
    string,
    Array<{ method: string; path: string; op: Record<string, unknown> }>
  >();
  for (const tag of tags) {
    const name = typeof tag.name === "string" ? tag.name : "";
    if (name && !docTagNames.has(name)) {
      operationsByTag.set(name, []);
    }
  }

  const paths = isRecord(document.paths) ? document.paths : {};
  for (const [pathKey, pathItem] of Object.entries(paths)) {
    if (!isRecord(pathItem)) continue;
    for (const method of HTTP_METHODS) {
      const op = pathItem[method];
      if (!isRecord(op)) continue;
      const opTags = Array.isArray(op.tags)
        ? op.tags.filter((t): t is string => typeof t === "string")
        : [];
      const primaryTag = opTags[0] || "未分组接口";
      if (!operationsByTag.has(primaryTag)) {
        operationsByTag.set(primaryTag, []);
      }
      operationsByTag.get(primaryTag)!.push({
        method: method.toUpperCase(),
        path: pathKey,
        op,
      });
    }
  }

  const endpointBlocks: string[] = ["## 接口明细"];
  for (const [tagName, operations] of operationsByTag.entries()) {
    if (operations.length === 0) continue;
    endpointBlocks.push(`\n### ${tagName}`);

    for (const { method, path, op } of operations) {
      const summary =
        typeof op.summary === "string" && op.summary.trim()
          ? ` — ${op.summary.trim()}`
          : "";
      const parts: string[] = [`\n#### ${method} ${path}${summary}`];

      if (typeof op.description === "string" && op.description.trim()) {
        parts.push(op.description.trim());
      }

      const isPublicOp =
        Array.isArray(op.security) && op.security.length === 0;
      parts.push(
        isPublicOp
          ? "- **认证要求**：公开接口（无需携带 `Authorization` 请求头）"
          : "- **认证要求**：需在请求头携带 `Authorization: Bearer <accessToken>`",
      );

      const params = Array.isArray(op.parameters)
        ? op.parameters.filter(isRecord)
        : [];
      const headerParams = params.filter((p) => p.in === "header");
      const pathParams = params.filter((p) => p.in === "path");
      const queryParams = params.filter((p) => p.in === "query");

      const headerTable = renderParamTable("请求头（Headers）", headerParams, document);
      const pathTable = renderParamTable("路径参数（Path）", pathParams, document);
      const queryTable = renderParamTable("查询参数（Query）", queryParams, document);
      if (headerTable) parts.push(headerTable);
      if (pathTable) parts.push(pathTable);
      if (queryTable) parts.push(queryTable);

      if (isRecord(op.requestBody) && isRecord(op.requestBody.content)) {
        const jsonMedia = op.requestBody.content["application/json"];
        if (isRecord(jsonMedia)) {
          const bodyFields = collectSchemaFields(jsonMedia.schema, document);
          const bodyTable = renderFieldTable(bodyFields);
          if (bodyTable) {
            parts.push(`**请求体（application/json）**\n\n${bodyTable}`);
          }
          const bodyExample = extractMediaExample(jsonMedia, document);
          if (bodyExample !== undefined) {
            parts.push(
              `**请求示例**\n\n\`\`\`json\n${JSON.stringify(bodyExample, null, 2)}\n\`\`\``,
            );
          }
        }
      }

      if (isRecord(op.responses)) {
        const sortedStatuses = Object.keys(op.responses).sort(
          (left, right) => Number(left) - Number(right),
        );
        if (sortedStatuses.length > 0) {
          const responseParts: string[] = ["**响应说明**"];
          for (const status of sortedStatuses) {
            const rawResp = op.responses[status];
            if (!isRecord(rawResp)) continue;
            const respDesc =
              typeof rawResp.description === "string"
                ? rawResp.description.trim()
                : "";
            responseParts.push(`- HTTP \`${status}\`：${respDesc}`);

            const jsonMedia = isRecord(rawResp.content)
              ? rawResp.content["application/json"]
              : null;
            if (isRecord(jsonMedia)) {
              if (status.startsWith("2")) {
                const respFields = collectSchemaFields(jsonMedia.schema, document);
                const respTable = renderFieldTable(respFields);
                if (respTable) responseParts.push(respTable);
              }
              const respExample = extractMediaExample(jsonMedia, document);
              if (respExample !== undefined) {
                responseParts.push(
                  `\`\`\`json\n${JSON.stringify(respExample, null, 2)}\n\`\`\``,
                );
              }
            }
          }
          parts.push(responseParts.join("\n\n"));
        }
      }

      endpointBlocks.push(parts.join("\n\n"));
    }
  }
  sections.push(endpointBlocks.join("\n"));

  const body = sections.join("\n\n");
  cachedLlmsBodyByDocument.set(document, body);
  return body;
}

/**
 * 基于当前 OpenAPI 3.1 文档动态生成面向 AI Agent 的 `llms.txt` 完整规范文本。
 * 与 Origin 无关的正文主体按文档对象缓存，避免重复遍历全量 Schema 造成 CPU 抖动。
 */
export function buildLlmsTxt(
  document: Record<string, unknown>,
  baseUrl = "",
): string {
  const info = isRecord(document.info) ? document.info : {};
  const title =
    typeof info.title === "string" && info.title.trim()
      ? info.title.trim()
      : "PureAdmin API · 接口文档";
  const version =
    typeof info.version === "string" && info.version.trim()
      ? info.version.trim()
      : "7.0.0";
  const openapiVersion =
    typeof document.openapi === "string" ? document.openapi : "3.1.0";

  const entryLinks = [
    "## 文档入口",
    "",
    `- LLM 文本规范（标准入口，公开免密码）：${toAbsoluteLink(LLMS_PUBLIC_PATHS[0], baseUrl)}`,
    `- LLM 文本规范（简短别名，公开免密码）：${toAbsoluteLink(LLMS_PUBLIC_PATHS[2], baseUrl)}`,
    `- LLM 文本规范（兼容别名，公开免密码）：${toAbsoluteLink(LLMS_PUBLIC_PATHS[1], baseUrl)}`,
    `- Scalar 交互文档（需文档密码）：${toAbsoluteLink(DOCS_COOKIE_PATH, baseUrl)}`,
    `- OpenAPI 3.1 JSON（需文档密码）：${toAbsoluteLink(`${DOCS_COOKIE_PATH}/openapi.json`, baseUrl)}`,
  ].join("\n");

  const header = [
    `# ${title}`,
    `> 版本：\`${version}\` | 规范：OpenAPI \`${openapiVersion}\` | 基础路径：\`${API_BASE_PATH}\` | 认证：Bearer Session Token + HttpOnly Refresh Cookie`,
    entryLinks,
  ].join("\n\n");

  return `${header}\n\n${buildLlmsStaticBody(document)}\n`;
}
