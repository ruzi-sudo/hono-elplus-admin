export interface HomePageCandidate {
  id: number;
  parentId: number | null;
  menuType: number | null;
  path: string | null;
  component: string | null;
  status: number | null;
  showLink: number | null;
}

export interface RoleHomeCandidate {
  roleId: number;
  code: string;
  homePageId: number | null;
}

export function isValidHomePagePath(
  path: string | null | undefined,
): path is string {
  if (typeof path !== "string") return false;
  const trimmed = path.trim();
  if (!trimmed || trimmed !== path) return false;
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed === "/") {
    return false;
  }
  return !/\s/.test(trimmed);
}

export function isReachableHomePage(
  pageId: number,
  allPages: readonly HomePageCandidate[],
): boolean {
  const pageMap = new Map(allPages.map((page) => [page.id, page]));
  const target = pageMap.get(pageId);
  if (!target) return false;
  if (
    target.menuType === 1 ||
    target.status !== 1 ||
    target.showLink === 0 ||
    !isValidHomePagePath(target.path) ||
    !target.component?.trim()
  ) {
    return false;
  }

  const visited = new Set<number>([target.id]);
  let cursor = target;
  while (cursor.parentId) {
    if (visited.has(cursor.parentId)) return false;
    const parent = pageMap.get(cursor.parentId);
    if (!parent) return false;
    if (parent.status !== 1 || parent.menuType === 1) return false;
    if (parent.path !== "/" && parent.showLink === 0) return false;
    visited.add(parent.id);
    cursor = parent;
  }

  return true;
}

export function resolveUserHomePath(
  role: RoleHomeCandidate | null | undefined,
  allPages: readonly HomePageCandidate[],
  grantedPageIds: ReadonlySet<number> | readonly number[],
): string {
  if (!role || !role.homePageId) return "";
  const isAdmin = role.code === "admin";
  const grantedSet =
    grantedPageIds instanceof Set ? grantedPageIds : new Set(grantedPageIds);
  const hasGrant = isAdmin || grantedSet.has(role.homePageId);
  if (!hasGrant) return "";
  if (!isReachableHomePage(role.homePageId, allPages)) return "";
  const page = allPages.find((item) => item.id === role.homePageId);
  return page?.path || "";
}
