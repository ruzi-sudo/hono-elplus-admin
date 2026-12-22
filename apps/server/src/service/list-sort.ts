export type SortDirection = "asc" | "desc";

export function resolveSort(
  sortBy: string | undefined,
  sortOrder: string | undefined,
  fields: readonly string[],
  fallback: string,
): { field: string; direction: SortDirection } {
  const field = sortBy && fields.includes(sortBy) ? sortBy : undefined;
  if (!field) return { field: fallback, direction: "desc" };
  return { field, direction: sortOrder === "asc" ? "asc" : "desc" };
}

export function parseSort(
  sort: string | undefined,
  fields: readonly string[],
  fallback: string,
): { field: string; direction: SortDirection } {
  if (!sort) return { field: fallback, direction: "desc" };
  const [rawField, rawDirection] = sort.split(",").map((part) => part.trim());
  return resolveSort(rawField, rawDirection?.toLowerCase(), fields, fallback);
}
