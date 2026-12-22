function toPascalWord(token: string): string {
  if (!token) return "";
  return token[0].toUpperCase() + token.slice(1);
}

function segmentsToRouteName(segments: string[]): string {
  const cleaned = segments
    .map((segment) => segment.trim().replace(/^:+/, ""))
    .filter(Boolean);

  if (cleaned.length > 1 && cleaned[cleaned.length - 1].toLowerCase() === "index") {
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

export function deriveRouteNameFromComponent(component?: string | null): string {
  const raw = component?.trim();
  if (!raw) return "";
  const normalized = raw
    .replace(/^\/+/, "")
    .replace(/^src\//i, "")
    .replace(/^views\//i, "")
    .replace(/\.(vue|tsx|jsx|ts|js)$/i, "");
  return segmentsToRouteName(normalized.split("/"));
}

export function deriveRouteName(input: {
  path?: string | null;
  component?: string | null;
  title?: string | null;
}): string {
  const fromPath = deriveRouteNameFromPath(input.path);
  if (fromPath) return fromPath;

  const fromComponent = deriveRouteNameFromComponent(input.component);
  if (fromComponent) return fromComponent;

  const rawTitle = input.title?.trim();
  if (!rawTitle) return "";
  const strippedTitle = rawTitle.replace(/^menus\./i, "");
  return segmentsToRouteName([strippedTitle]);
}
