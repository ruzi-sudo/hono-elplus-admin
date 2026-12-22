import { pinyin } from "pinyin-pro";

function toPascalWord(token: string): string {
  if (!token) return "";
  return token[0].toUpperCase() + token.slice(1);
}

function segmentsToRouteName(segments: string[]): string {
  const cleaned = segments
    .map((segment) => segment.trim().replace(/^:+/, ""))
    .filter(Boolean);

  if (
    cleaned.length > 1 &&
    cleaned[cleaned.length - 1].toLowerCase() === "index"
  ) {
    cleaned.pop();
  }

  const words = cleaned.flatMap((segment) =>
    segment
      .split(/[^a-zA-Z0-9]+/)
      .map((part) => part.trim())
      .filter(Boolean)
      .map(toPascalWord),
  );

  const joined = words.join("");
  if (!joined) return "";
  return /^[0-9]/.test(joined) ? `Route${joined}` : joined;
}

export function deriveRouteNameFromPath(path?: string | null): string {
  const raw = path?.trim();
  if (!raw || raw === "/" || /^https?:\/\//i.test(raw)) return "";
  return segmentsToRouteName(raw.split("/"));
}

export function deriveRouteNameFromComponent(
  component?: string | null,
): string {
  const raw = component?.trim();
  if (!raw) return "";
  const normalized = raw
    .replace(/^\/+/, "")
    .replace(/^src\//i, "")
    .replace(/^views\//i, "")
    .replace(/\.(vue|tsx|jsx|ts|js)$/i, "");
  return segmentsToRouteName(normalized.split("/"));
}

export function deriveRouteNameFromTitle(title?: string | null): string {
  const raw = title?.trim();
  if (!raw) return "";
  const stripped = raw.replace(/^menus\./i, "");
  const ascii = segmentsToRouteName([stripped]);
  if (ascii && !/[\u4e00-\u9fa5]/.test(stripped)) {
    return ascii;
  }

  const romanized = pinyin(stripped, { toneType: "none", type: "array" });
  return segmentsToRouteName(romanized);
}

export function deriveRouteName(input: {
  path?: string | null;
  component?: string | null;
  title?: string | null;
}): string {
  return (
    deriveRouteNameFromPath(input.path) ||
    deriveRouteNameFromComponent(input.component) ||
    deriveRouteNameFromTitle(input.title)
  );
}

export function collectExistingRouteNames(
  tree?: Record<string, unknown>[],
  names = new Set<string>(),
): Set<string> {
  if (!Array.isArray(tree)) return names;
  for (const node of tree) {
    if (typeof node?.name === "string" && node.name.trim()) {
      names.add(node.name.trim());
    }
    if (Array.isArray(node?.children)) {
      collectExistingRouteNames(
        node.children as Record<string, unknown>[],
        names,
      );
    }
  }
  return names;
}

export function ensureUniqueRouteName(
  baseName: string,
  existingNames: ReadonlySet<string>,
): string {
  if (!baseName) return "";
  if (!existingNames.has(baseName)) return baseName;
  let suffix = 2;
  while (existingNames.has(`${baseName}${suffix}`)) {
    suffix += 1;
  }
  return `${baseName}${suffix}`;
}
