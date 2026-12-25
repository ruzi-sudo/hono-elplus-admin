import type { Context } from "hono";
import { resolveTrustedProxyHops } from "../service/client-ip";
import {
  APP_KEY_HEADER,
  APP_NONCE_HEADER,
  APP_SECRET_HEADER,
  APP_SIGNATURE_HEADER,
  APP_TIMESTAMP_HEADER,
  OPEN_API_BASE_PATH,
  OPEN_API_DOCS_PATH,
  OPEN_API_LLMS_PATHS,
} from "./constants";

const HTTP_METHODS = ["get", "post"] as const;
const MAX_SCHEMA_DEPTH = 4;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function escapeTableCell(value: string): string {
  return value.replaceAll("|", "\\|").replace(/\r?\n/g, " ").trim();
}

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

function resolveForwardedProto(
  forwardedProtoHeader: string | undefined,
  trustedHops: number,
): "http" | "https" | undefined {
  if (!forwardedProtoHeader || trustedHops <= 0) return undefined;
  const protos = forwardedProtoHeader
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(
      (item): item is "http" | "https" => item === "http" || item === "https",
    );
  if (protos.length === 0) return undefined;
  return protos[Math.max(0, protos.length - trustedHops)];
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
  return hosts[Math.max(0, hosts.length - trustedHops)];
}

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

  const protocol = forwardedProto || fallbackProtocol;
  const host = forwardedHost || c.req.header("host")?.trim() || fallbackHost;
  if (!host) return "";
  return `${protocol}://${host}`;
}

function resolveSchemaRef(
  rawSchema: unknown,
  doc: Record<string, unknown>,
  seen = new Set<string>(),
): Record<string, unknown> | null {
  if (!isRecord(rawSchema)) return null;
  if (typeof rawSchema.$ref === "string") {
    const ref = rawSchema.$ref;
    if (seen.has(ref) || !ref.startsWith("#/components/schemas/")) return null;
    const name = ref.slice("#/components/schemas/".length);
    const components = isRecord(doc.components) ? doc.components : undefined;
    const schemas =
      components && isRecord(components.schemas)
        ? components.schemas
        : undefined;
    const target = schemas?.[name];
    if (!isRecord(target)) return null;
    const nextSeen = new Set(seen);
    nextSeen.add(ref);
    const resolved = resolveSchemaRef(target, doc, nextSeen);
    if (!resolved) return null;
    const { $ref: _ignored, ...rest } = rawSchema;
    return { ...resolved, ...rest };
  }
  return rawSchema;
}

function describeSchemaType(
  rawSchema: unknown,
  doc: Record<string, unknown>,
): string {
  const schema = resolveSchemaRef(rawSchema, doc);
  if (!schema) return "unknown";
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    return schema.enum.map((v) => `\`${String(v)}\``).join(" \\| ");
  }
  if (Array.isArray(schema.type)) {
    return schema.type.join(" \\| ");
  }
  if (schema.type === "array") {
    return `array<${describeSchemaType(schema.items, doc)}>`;
  }
  if (Array.isArray(schema.anyOf) && schema.anyOf.length > 0) {
    return schema.anyOf
      .map((item) => describeSchemaType(item, doc))
      .join(" \\| ");
  }
  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
    return schema.oneOf
      .map((item) => describeSchemaType(item, doc))
      .join(" \\| ");
  }
  if (typeof schema.type === "string") {
    return typeof schema.format === "string"
      ? `${schema.type}(${schema.format})`
      : schema.type;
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
): FieldRow[] {
  if (depth >= MAX_SCHEMA_DEPTH) return [];
  const schema = resolveSchemaRef(rawSchema, doc);
  if (!schema) return [];

  if (schema.type === "array" && schema.items) {
    const itemPrefix = prefix ? `${prefix}[]` : "[]";
    return collectSchemaFields(schema.items, doc, itemPrefix, depth + 1);
  }

  if (!isRecord(schema.properties)) return [];
  const requiredSet = new Set(
    Array.isArray(schema.required)
      ? schema.required.filter((k): k is string => typeof k === "string")
      : [],
  );

  const rows: FieldRow[] = [];
  for (const [key, propSchema] of Object.entries(schema.properties)) {
    const resolved = resolveSchemaRef(propSchema, doc);
    const fieldPath = prefix ? `${prefix}.${key}` : key;
    const rawDesc =
      typeof resolved?.description === "string" ? resolved.description : "";
    rows.push({
      path: fieldPath,
      type: describeSchemaType(resolved, doc),
      required: requiredSet.has(key),
      description: escapeTableCell(flattenInlineEnumTable(rawDesc)),
    });

    if (resolved?.type === "object" && isRecord(resolved.properties)) {
      rows.push(...collectSchemaFields(resolved, doc, fieldPath, depth + 1));
    } else if (resolved?.type === "array" && resolved.items) {
      const resolvedItem = resolveSchemaRef(resolved.items, doc);
      if (
        resolvedItem?.type === "object" &&
        isRecord(resolvedItem.properties)
      ) {
        rows.push(
          ...collectSchemaFields(
            resolvedItem,
            doc,
            `${fieldPath}[]`,
            depth + 1,
          ),
        );
      }
    }
  }
  return rows;
}

function extractMediaExample(media: Record<string, unknown>): unknown {
  if (media.example !== undefined) return media.example;
  if (isRecord(media.examples)) {
    const first = Object.values(media.examples)[0];
    if (isRecord(first) && first.value !== undefined) return first.value;
  }
  return undefined;
}

function renderFieldTable(rows: FieldRow[]): string[] {
  if (rows.length === 0) return [];
  return [
    "| 字段 | 类型 | 必填 | 说明 |",
    "| --- | --- | --- | --- |",
    ...rows.map(
      (row) =>
        `| \`${row.path}\` | ${row.type} | ${row.required ? "是" : "否"} | ${row.description || "-"} |`,
    ),
  ];
}

function formatOverviewForLlms(description: string): string {
  return description
    .split(/\r?\n/)
    .map((line) => (line.startsWith("# ") ? `## ${line.slice(2)}` : line))
    .join("\n")
    .trim();
}

export function buildLlmsTxt(
  doc: Record<string, unknown>,
  origin = "",
): string {
  const info = isRecord(doc.info) ? doc.info : {};
  const title =
    typeof info.title === "string"
      ? info.title
      : "PureAdmin Open API · 公共接口";
  const version = typeof info.version === "string" ? info.version : "1.0.0";
  const description =
    typeof info.description === "string" ? info.description : "";

  const withOrigin = (path: string) => (origin ? `${origin}${path}` : path);

  const lines: string[] = [
    `# ${title}`,
    "",
    `> OpenAPI 3.1 开放服务接口规范（版本 \`${version}\`），统一路径前缀 \`${OPEN_API_BASE_PATH}\`，仅开放 \`GET\` / \`POST\` 方法。受保护端点需通过 \`${APP_KEY_HEADER}\` + \`${APP_TIMESTAMP_HEADER}\` + \`${APP_NONCE_HEADER}\` + \`${APP_SIGNATURE_HEADER}\` 进行 HMAC-SHA256 签名与防重放校验（严禁在网络请求中发送 \`${APP_SECRET_HEADER}\`）。`,
    "",
    "## 文档入口",
    "",
    `- Scalar 交互文档：${withOrigin(OPEN_API_DOCS_PATH)}`,
    `- OpenAPI 3.1 JSON：${withOrigin(`${OPEN_API_DOCS_PATH}/openapi.json`)}`,
    `- 标准 llms.txt：${withOrigin(OPEN_API_LLMS_PATHS[0])}`,
    `- 兼容别名：${withOrigin(OPEN_API_LLMS_PATHS[2])}、${withOrigin(OPEN_API_LLMS_PATHS[1])}`,
    "",
  ];

  if (description) {
    lines.push(formatOverviewForLlms(description), "");
  }

  const tags = Array.isArray(doc.tags) ? doc.tags : [];
  for (const tag of tags) {
    if (!isRecord(tag) || typeof tag.name !== "string") continue;
    if (tag.name === "llms.txt") continue;
    if (typeof tag.description === "string" && tag.description.trim()) {
      lines.push(`## ${tag.name}`, "", tag.description.trim(), "");
    }
  }

  lines.push("## 公开接口明细", "");

  const paths = isRecord(doc.paths) ? doc.paths : {};
  const grouped = new Map<
    string,
    Array<{ method: string; path: string; op: Record<string, unknown> }>
  >();

  for (const [pathKey, rawPathItem] of Object.entries(paths)) {
    if (!isRecord(rawPathItem)) continue;
    for (const method of HTTP_METHODS) {
      const op = rawPathItem[method];
      if (!isRecord(op)) continue;
      const opTags = Array.isArray(op.tags)
        ? op.tags.filter((t): t is string => typeof t === "string")
        : [];
      const groupName = opTags[0] || "其他接口";
      const list = grouped.get(groupName) ?? [];
      list.push({ method: method.toUpperCase(), path: pathKey, op });
      grouped.set(groupName, list);
    }
  }

  const orderedGroups = tags
    .map((t) => (isRecord(t) && typeof t.name === "string" ? t.name : ""))
    .filter((name) => name && grouped.has(name));
  for (const name of grouped.keys()) {
    if (!orderedGroups.includes(name)) orderedGroups.push(name);
  }

  for (const groupName of orderedGroups) {
    const items = grouped.get(groupName) ?? [];
    if (items.length === 0) continue;
    lines.push(`### ${groupName}`, "");

    for (const { method, path, op } of items) {
      const summary = typeof op.summary === "string" ? op.summary : "";
      const opDesc = typeof op.description === "string" ? op.description : "";
      const isPublicNoAuth =
        Array.isArray(op.security) && op.security.length === 0;

      lines.push(`#### ${method} ${path}${summary ? ` — ${summary}` : ""}`, "");
      if (opDesc) lines.push(opDesc, "");

      if (isPublicNoAuth) {
        lines.push("- **鉴权方式**：公开匿名访问（受严格 IP 限流保护）", "");
      } else {
        lines.push(
          `- **签名说明**：\`METHOD\` 为 \`${method}\`，\`pathname\` 为 \`${path}\`（不含 query string），\`body\` 取原始请求体 UTF-8 字节的 SHA-256 摘要，需携带 \`${APP_KEY_HEADER}\`、\`${APP_TIMESTAMP_HEADER}\`、\`${APP_NONCE_HEADER}\`、\`${APP_SIGNATURE_HEADER}\`（严禁发送 \`${APP_SECRET_HEADER}\`）。`,
          "",
        );
      }

      const rawParams = Array.isArray(op.parameters) ? op.parameters : [];
      const headerParams = rawParams.filter(
        (p): p is Record<string, unknown> =>
          isRecord(p) &&
          p.in === "header" &&
          String(p.name || "").toLowerCase() !==
            APP_SECRET_HEADER.toLowerCase(),
      );
      if (
        !isPublicNoAuth &&
        !headerParams.some(
          (p) =>
            String(p.name || "").toLowerCase() === APP_KEY_HEADER.toLowerCase(),
        )
      ) {
        headerParams.unshift({
          name: APP_KEY_HEADER,
          in: "header",
          required: true,
          description: "平台分配的应用标识（8-64 位字母、数字、_、-）",
        });
      }
      const queryParams = rawParams.filter(
        (p): p is Record<string, unknown> => isRecord(p) && p.in === "query",
      );

      if (headerParams.length > 0) {
        lines.push(
          "**请求头（Headers）**",
          "",
          "| 名称 | 必填 | 说明 |",
          "| --- | --- | --- |",
          ...headerParams.map((p) => {
            const name = String(p.name ?? "");
            const required = p.required === true ? "是" : "否";
            const desc = escapeTableCell(
              flattenInlineEnumTable(
                typeof p.description === "string" ? p.description : "",
              ),
            );
            return `| \`${name}\` | ${required} | ${desc || "-"} |`;
          }),
          "",
        );
      }

      if (queryParams.length > 0) {
        lines.push(
          "**查询参数（Query）**",
          "",
          "| 参数 | 类型 | 必填 | 说明 |",
          "| --- | --- | --- | --- |",
          ...queryParams.map((p) => {
            const name = String(p.name ?? "");
            const type = describeSchemaType(p.schema, doc);
            const required = p.required === true ? "是" : "否";
            const desc = escapeTableCell(
              flattenInlineEnumTable(
                typeof p.description === "string"
                  ? p.description
                  : isRecord(p.schema) &&
                      typeof p.schema.description === "string"
                    ? p.schema.description
                    : "",
              ),
            );
            return `| \`${name}\` | ${type} | ${required} | ${desc || "-"} |`;
          }),
          "",
        );
      }

      const reqBody = isRecord(op.requestBody) ? op.requestBody : undefined;
      const reqContent =
        reqBody && isRecord(reqBody.content) ? reqBody.content : undefined;
      const jsonReqMedia =
        reqContent && isRecord(reqContent["application/json"])
          ? reqContent["application/json"]
          : undefined;
      if (jsonReqMedia) {
        const reqRows = collectSchemaFields(jsonReqMedia.schema, doc);
        if (reqRows.length > 0) {
          lines.push(
            "**请求体（application/json）**",
            "",
            ...renderFieldTable(reqRows),
            "",
          );
        }
        const reqExample = extractMediaExample(jsonReqMedia);
        if (reqExample !== undefined) {
          lines.push("```json", JSON.stringify(reqExample, null, 2), "```", "");
        }
      }

      const responses = isRecord(op.responses) ? op.responses : {};
      const statusKeys = Object.keys(responses).toSorted(
        (a, b) => Number(a) - Number(b),
      );
      if (statusKeys.length > 0) {
        lines.push("**响应明细**", "");
        for (const statusCode of statusKeys) {
          const resp = responses[statusCode];
          if (!isRecord(resp)) continue;
          const respDesc =
            typeof resp.description === "string" ? resp.description : "";
          lines.push(
            `- \`HTTP ${statusCode}\`${respDesc ? ` — ${respDesc}` : ""}`,
          );
          const respContent = isRecord(resp.content) ? resp.content : undefined;
          const respJson =
            respContent && isRecord(respContent["application/json"])
              ? respContent["application/json"]
              : undefined;
          if (respJson) {
            if (statusCode.startsWith("2")) {
              const respRows = collectSchemaFields(respJson.schema, doc);
              if (respRows.length > 0) {
                lines.push("", ...renderFieldTable(respRows));
              }
            }
            const respExample = extractMediaExample(respJson);
            if (respExample !== undefined) {
              lines.push(
                "",
                "```json",
                JSON.stringify(respExample, null, 2),
                "```",
              );
            }
          }
          lines.push("");
        }
      }
    }
  }

  return `${lines.join("\n").trim()}\n`;
}
