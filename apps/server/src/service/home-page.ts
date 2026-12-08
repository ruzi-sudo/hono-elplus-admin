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

export function isValidHomePagePath(path: string | null | undefined): path is string {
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
  roles: readonly RoleHomeCandidate[],
  allPages: readonly HomePageCandidate[],
  rolePageGrants: readonly { roleId: number; pageId: number }[],
): string {
  const pageMap = new Map(allPages.map((page) => [page.id, page]));
  const grantMap = new Map<number, Set<number>>();
  for (const grant of rolePageGrants) {
    let pageIds = grantMap.get(grant.roleId);
    if (!pageIds) {
      pageIds = new Set<number>();
      grantMap.set(grant.roleId, pageIds);
    }
    pageIds.add(grant.pageId);
  }

  for (const role of roles) {
    if (!role.homePageId) continue;
    const isAdmin = role.code === "admin";
    const hasGrant = isAdmin || Boolean(grantMap.get(role.roleId)?.has(role.homePageId));
    if (!hasGrant) continue;
    if (!isReachableHomePage(role.homePageId, allPages)) continue;
    const page = pageMap.get(role.homePageId);
    if (page?.path) return page.path;
  }

  return "";
}
