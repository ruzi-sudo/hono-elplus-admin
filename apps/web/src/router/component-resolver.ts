/** Resolve a menu component only against exact keys from the controlled views glob. */
export function resolveMenuComponent<T>(
  modules: Record<string, T>,
  component: string | undefined,
  path: string
): T {
  const relative = (component || path)
    .replace(/^\/?src\/views\//, "")
    .replace(/^\/?views\//, "")
    .replace(/^\//, "");
  if (
    !relative ||
    relative.split("/").some(segment => !segment || segment === "." || segment === "..")
  ) {
    throw new Error(`Invalid menu component: ${component || path}`);
  }
  const base = `/src/views/${relative}`;
  const candidates = /\.(vue|tsx)$/.test(relative)
    ? [base]
    : [base + ".vue", base + ".tsx", base + "/index.vue", base + "/index.tsx"];
  const matches = candidates.filter(key => Object.hasOwn(modules, key));
  if (matches.length !== 1)
    throw new Error(
      `Menu component ${matches.length ? "is ambiguous" : "was not found"}: ${component || path}`
    );
  return modules[matches[0]];
}
