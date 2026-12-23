import { eq, and, ne, inArray, asc } from "drizzle-orm";
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from "../common/exception";
import { getDb } from "../db";
import { sysPages, sysRoles, sysRolePages, sysUserRoles } from "../db/schema";
import type { AuthenticatedUser } from "../middlewares/auth";
import { assertSystemAdmin, isSystemAdmin } from "../middlewares/rbac";
import { isReachableHomePage } from "./home-page";
import { deriveRouteName } from "./menu-route-name";
import { assertValidMenuFields } from "./menu-validation";

function mapPage(p: {
  id: number;
  parentId: number | null;
  menuType: number | null;
  title: string;
  name: string | null;
  path: string | null;
  component: string | null;
  rank: number | null;
  redirect: string | null;
  icon: string | null;
  extraIcon: string | null;
  enterTransition: string | null;
  leaveTransition: string | null;
  activePath: string | null;
  auths: string | null;
  keepAlive: number | null;
  hiddenTag: number | null;
  fixedTag: number | null;
  showLink: number | null;
  showParent: number | null;
  status: number | null;
}) {
  return {
    parentId: p.parentId ?? 0,
    id: p.id,
    menuType: p.menuType ?? 0,
    title: p.title,
    name: p.name || "",
    path: p.path || "",
    component: p.component || "",
    rank: p.rank,
    redirect: p.redirect || "",
    icon: p.icon || "",
    extraIcon: p.extraIcon || "",
    enterTransition: p.enterTransition || "",
    leaveTransition: p.leaveTransition || "",
    activePath: p.activePath || "",
    auths: p.auths || "",
    keepAlive: p.keepAlive === 1,
    hiddenTag: p.hiddenTag === 1,
    fixedTag: p.fixedTag === 1,
    showLink: p.showLink !== 0,
    showParent: p.showParent === 1,
    status: p.status ?? 1,
  };
}

export async function listAllMenus() {
  const db = await getDb();
  const rows = await db
    .select()
    .from(sysPages)
    .orderBy(asc(sysPages.parentId), asc(sysPages.rank), asc(sysPages.id));
  return rows.map(mapPage);
}

export async function getMenuById(id: number) {
  const db = await getDb();
  const [row] = await db
    .select()
    .from(sysPages)
    .where(eq(sysPages.id, id))
    .limit(1);
  if (!row) {
    throw new NotFoundException("Menu not found");
  }
  return mapPage(row);
}

export async function getRoleMenuTree(user?: AuthenticatedUser) {
  const db = await getDb();
  const rows = await db
    .select({
      parentId: sysPages.parentId,
      id: sysPages.id,
      menuType: sysPages.menuType,
      title: sysPages.title,
      path: sysPages.path,
      component: sysPages.component,
      showLink: sysPages.showLink,
      status: sysPages.status,
    })
    .from(sysPages)
    .orderBy(asc(sysPages.parentId), asc(sysPages.id));

  let assignableIds: Set<number> | null = null;
  if (user && !isSystemAdmin(user)) {
    const grantedRows = await db
      .selectDistinct({ pageId: sysRolePages.pageId })
      .from(sysRolePages)
      .innerJoin(sysUserRoles, eq(sysRolePages.roleId, sysUserRoles.roleId))
      .innerJoin(sysRoles, eq(sysRolePages.roleId, sysRoles.id))
      .innerJoin(sysPages, eq(sysRolePages.pageId, sysPages.id))
      .where(
        and(
          eq(sysUserRoles.userId, user.userId),
          eq(sysRoles.status, 1),
          eq(sysPages.status, 1),
        ),
      );
    assignableIds = new Set(grantedRows.map((row) => row.pageId));
  }

  return rows.map((r) => ({
    parentId: r.parentId ?? 0,
    id: r.id,
    menuType: r.menuType ?? 0,
    title: r.title,
    path: r.path || "",
    component: r.component || "",
    showLink: r.showLink !== 0,
    status: r.status ?? 1,
    assignable: assignableIds === null || assignableIds.has(r.id),
  }));
}

export async function getMenuIdsByRoleId(roleId: number) {
  const db = await getDb();
  const rows = await db
    .select({ pageId: sysRolePages.pageId })
    .from(sysRolePages)
    .where(eq(sysRolePages.roleId, roleId));
  return rows.map((r) => r.pageId);
}

export function collectForbiddenPaths(
  allActivePages: ReadonlyArray<{
    id: number;
    menuType: number | null;
    path: string | null;
    component: string | null;
    status: number | null;
  }>,
  allowedPageIds: ReadonlySet<number>,
): string[] {
  const paths = new Set<string>();
  for (const page of allActivePages) {
    if (page.menuType === 1 || page.status !== 1) continue;
    const path = page.path?.trim();
    if (!path || path === "/" || !path.startsWith("/")) continue;
    if (!page.component?.trim()) continue;
    if (allowedPageIds.has(page.id)) continue;
    paths.add(path);
  }
  return [...paths].sort();
}

export async function getAsyncRoutesWithForbidden(roles: string[]) {
  const db = await getDb();
  const isAdmin = roles.includes("admin");

  const allActivePages = await db
    .select()
    .from(sysPages)
    .where(eq(sysPages.status, 1))
    .orderBy(asc(sysPages.parentId), asc(sysPages.rank), asc(sysPages.id));

  if (isAdmin) {
    const pages = allActivePages.filter((p) => p.menuType !== 1);
    return {
      routes: buildRouterTree(pages),
      forbiddenPaths: [] as string[],
    };
  }

  const roleRows =
    roles.length > 0
      ? await db
          .select({ id: sysRoles.id })
          .from(sysRoles)
          .where(and(inArray(sysRoles.code, roles), eq(sysRoles.status, 1)))
      : [];

  const roleIds = roleRows.map((r) => r.id);
  if (roleIds.length === 0) {
    return {
      routes: [],
      forbiddenPaths: collectForbiddenPaths(allActivePages, new Set()),
    };
  }

  const pageRows = await db
    .selectDistinct({ id: sysPages.id })
    .from(sysPages)
    .innerJoin(sysRolePages, eq(sysPages.id, sysRolePages.pageId))
    .where(
      and(
        inArray(sysRolePages.roleId, roleIds),
        ne(sysPages.menuType, 1),
        eq(sysPages.status, 1),
      ),
    );

  const pageIds = pageRows.map((r) => r.id);
  const includeIds = collectPageIdsWithAncestors(allActivePages, pageIds);
  const pages = allActivePages.filter(
    (p) => includeIds.has(p.id) && p.menuType !== 1,
  );

  return {
    routes: buildRouterTree(pages),
    forbiddenPaths: collectForbiddenPaths(allActivePages, includeIds),
  };
}

export async function getAsyncRoutes(roles: string[]) {
  const { routes } = await getAsyncRoutesWithForbidden(roles);
  return routes;
}

function collectPageIdsWithAncestors(
  pages: (typeof sysPages.$inferSelect)[],
  pageIds: number[],
) {
  const includeIds = new Set(pageIds);
  const pageMap = new Map(pages.map((p) => [p.id, p]));

  for (const pageId of pageIds) {
    let cursor = pageMap.get(pageId);
    while (cursor?.parentId) {
      includeIds.add(cursor.parentId);
      cursor = pageMap.get(cursor.parentId);
    }
  }

  return includeIds;
}

function buildRouterTree(pages: (typeof sysPages.$inferSelect)[]) {
  const filteredPages = pages.filter((p) => p.path !== "/" && p.menuType !== 1);
  const layoutId = pages.find((p) => p.path === "/")?.id;

  const layoutPage = pages.find((p) => p.path === "/");
  const childrenMap = new Map<number, (typeof sysPages.$inferSelect)[]>();
  for (const page of filteredPages) {
    const parentId = page.parentId ?? 0;
    if (!childrenMap.has(parentId)) childrenMap.set(parentId, []);
    childrenMap.get(parentId)!.push(page);
  }

  const toRoute = (page: typeof sysPages.$inferSelect) => {
    const children = (childrenMap.get(page.id) || []).map(toRoute);
    return {
      path: page.path || "",
      name: page.name || undefined,
      component: page.component || undefined,
      redirect: page.redirect || undefined,
      meta: {
        icon: page.icon || layoutPage?.icon || undefined,
        title: page.title,
        rank: page.rank ?? undefined,
        showLink: page.showLink !== 0,
        keepAlive: page.keepAlive === 1,
        hiddenTag: page.hiddenTag === 1,
        fixedTag: page.fixedTag === 1,
        auths: page.auths ? page.auths.split(",").filter(Boolean) : undefined,
      },
      ...(children.length > 0 ? { children } : {}),
    };
  };

  const topLevelParentIds = layoutId ? [layoutId, 0] : [0];
  const seenIds = new Set<number>();
  const routes: Array<ReturnType<typeof toRoute>> = [];
  for (const parentId of topLevelParentIds) {
    for (const page of childrenMap.get(parentId) || []) {
      if (seenIds.has(page.id)) continue;
      seenIds.add(page.id);
      routes.push(toRoute(page));
    }
  }

  return routes;
}

function normalizeOptionalString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export async function createMenu(
  params: Record<string, any>,
  actor?: AuthenticatedUser,
) {
  if (actor) {
    assertSystemAdmin(actor);
  }
  const menuType = Number(params.menuType ?? 0);

  const db = await getDb();
  const parentId = Number(params.parentId) || 0;
  const title = typeof params.title === "string" ? params.title.trim() : "";

  await assertValidParent(db, parentId);

  const path = menuType === 1 ? null : normalizeOptionalString(params.path);
  const component =
    menuType === 1 ? null : normalizeOptionalString(params.component);
  const explicitName =
    menuType === 1 ? null : normalizeOptionalString(params.name);
  const name =
    menuType === 1
      ? null
      : explicitName || deriveRouteName({ path, component, title }) || null;
  const redirect =
    menuType === 1 ? null : normalizeOptionalString(params.redirect);
  const activePath =
    menuType === 1 ? null : normalizeOptionalString(params.activePath);

  const icon = menuType === 1 ? null : normalizeOptionalString(params.icon);
  const extraIcon =
    menuType === 1 ? null : normalizeOptionalString(params.extraIcon);

  assertValidMenuFields({
    menuType,
    name,
    path,
    component,
    redirect,
    activePath,
    icon,
    extraIcon,
  });

  await assertUniqueRouteFields(db, { menuType, name, path });

  const [result] = await db.insert(sysPages).values({
    parentId,
    menuType,
    title,
    name,
    path,
    component,
    rank: params.rank ?? 99,
    redirect,
    icon,
    extraIcon,
    enterTransition:
      menuType === 1 ? null : normalizeOptionalString(params.enterTransition),
    leaveTransition:
      menuType === 1 ? null : normalizeOptionalString(params.leaveTransition),
    activePath,
    auths: normalizeOptionalString(params.auths),
    keepAlive: menuType === 1 ? 0 : (params.keepAlive ?? 0),
    hiddenTag: menuType === 1 ? 0 : (params.hiddenTag ?? 0),
    fixedTag: menuType === 1 ? 0 : (params.fixedTag ?? 0),
    showLink: menuType === 1 ? 1 : (params.showLink ?? 1),
    showParent: menuType === 1 ? 0 : (params.showParent ?? 0),
    status: params.status ?? 1,
  } as typeof sysPages.$inferInsert);
  return { id: Number(result.insertId) };
}

export async function updateMenu(
  params: Record<string, any>,
  actor?: AuthenticatedUser,
) {
  if (actor) {
    assertSystemAdmin(actor);
  }
  const db = await getDb();
  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({
        id: sysPages.id,
        parentId: sysPages.parentId,
        menuType: sysPages.menuType,
        title: sysPages.title,
        name: sysPages.name,
        path: sysPages.path,
        component: sysPages.component,
        redirect: sysPages.redirect,
        activePath: sysPages.activePath,
        icon: sysPages.icon,
        extraIcon: sysPages.extraIcon,
        auths: sysPages.auths,
        status: sysPages.status,
        showLink: sysPages.showLink,
      })
      .from(sysPages)
      .where(eq(sysPages.id, params.id))
      .for("update");
    if (!existing) {
      throw new NotFoundException("Menu not found");
    }

    const nextParentId =
      params.parentId !== undefined
        ? Number(params.parentId) || 0
        : (existing.parentId ?? 0);
    const nextMenuType =
      params.menuType !== undefined
        ? Number(params.menuType)
        : (existing.menuType ?? 0);
    const nextTitle =
      params.title !== undefined
        ? typeof params.title === "string"
          ? params.title.trim()
          : existing.title
        : existing.title;
    const nextPath =
      nextMenuType === 1
        ? null
        : params.path !== undefined
          ? normalizeOptionalString(params.path)
          : existing.path;
    const nextComponent =
      nextMenuType === 1
        ? null
        : params.component !== undefined
          ? normalizeOptionalString(params.component)
          : existing.component;
    const rawNextName =
      nextMenuType === 1
        ? null
        : params.name !== undefined
          ? normalizeOptionalString(params.name)
          : existing.name;
    const nextName =
      nextMenuType === 1
        ? null
        : rawNextName ||
          (params.name !== undefined ||
          params.path !== undefined ||
          params.component !== undefined
            ? deriveRouteName({
                path: nextPath,
                component: nextComponent,
                title: nextTitle,
              }) || null
            : existing.name);
    const nextRedirect =
      nextMenuType === 1
        ? null
        : params.redirect !== undefined
          ? normalizeOptionalString(params.redirect)
          : existing.redirect;
    const nextActivePath =
      nextMenuType === 1
        ? null
        : params.activePath !== undefined
          ? normalizeOptionalString(params.activePath)
          : existing.activePath;
    const nextIcon =
      nextMenuType === 1
        ? null
        : params.icon !== undefined
          ? normalizeOptionalString(params.icon)
          : existing.icon;
    const nextExtraIcon =
      nextMenuType === 1
        ? null
        : params.extraIcon !== undefined
          ? normalizeOptionalString(params.extraIcon)
          : existing.extraIcon;

    assertValidMenuFields({
      menuType: nextMenuType,
      name: nextName,
      path: nextPath,
      component: nextComponent,
      redirect: nextRedirect,
      activePath: nextActivePath,
      icon: nextIcon,
      extraIcon: nextExtraIcon,
    });

    if (params.parentId !== undefined) {
      await assertValidParent(tx, nextParentId, params.id);
    }
    await assertUniqueRouteFields(
      tx,
      {
        menuType: nextMenuType,
        name:
          params.name !== undefined || nextName !== existing.name
            ? nextName
            : undefined,
        path: params.path !== undefined ? nextPath : undefined,
      },
      params.id,
    );

    const affectsReachability =
      params.parentId !== undefined ||
      params.menuType !== undefined ||
      params.path !== undefined ||
      params.component !== undefined ||
      params.status !== undefined ||
      params.showLink !== undefined;

    if (affectsReachability) {
      const allPages = await tx
        .select({
          id: sysPages.id,
          parentId: sysPages.parentId,
          menuType: sysPages.menuType,
          path: sysPages.path,
          component: sysPages.component,
          status: sysPages.status,
          showLink: sysPages.showLink,
        })
        .from(sysPages);
      const affectedIds = collectDescendantIds(allPages, params.id);
      const nextPages = allPages.map((page) => {
        if (page.id !== params.id) return page;
        return {
          ...page,
          parentId: nextParentId,
          menuType: nextMenuType,
          path: nextPath,
          component: nextComponent,
          status: params.status !== undefined ? params.status : page.status,
          showLink:
            params.showLink !== undefined ? params.showLink : page.showLink,
        };
      });
      const invalidatedIds = affectedIds.filter(
        (pageId) => !isReachableHomePage(pageId, nextPages),
      );
      await assertRoleHomePagesNotInUse(tx, invalidatedIds);
    }

    const updateData: Record<string, any> = {};
    const nullableStringFields = new Set([
      "name",
      "path",
      "component",
      "redirect",
      "icon",
      "extraIcon",
      "enterTransition",
      "leaveTransition",
      "activePath",
      "auths",
    ]);
    const fields = [
      "parentId",
      "menuType",
      "title",
      "name",
      "path",
      "component",
      "rank",
      "redirect",
      "icon",
      "extraIcon",
      "enterTransition",
      "leaveTransition",
      "activePath",
      "auths",
      "keepAlive",
      "hiddenTag",
      "fixedTag",
      "showLink",
      "showParent",
      "status",
    ];
    for (const f of fields) {
      if (params[f] === undefined) continue;
      if (f === "parentId") {
        updateData[f] = nextParentId;
      } else if (f === "menuType") {
        updateData[f] = nextMenuType;
      } else if (f === "title") {
        updateData[f] = nextTitle;
      } else if (f === "name") {
        updateData[f] = nextName;
      } else if (f === "path") {
        updateData[f] = nextPath;
      } else if (f === "component") {
        updateData[f] = nextComponent;
      } else if (nullableStringFields.has(f)) {
        updateData[f] = normalizeOptionalString(params[f]);
      } else {
        updateData[f] = params[f];
      }
    }
    if (nextMenuType === 1 && existing.menuType !== 1) {
      updateData.name = null;
      updateData.path = null;
      updateData.component = null;
      updateData.redirect = null;
      updateData.icon = null;
      updateData.extraIcon = null;
      updateData.enterTransition = null;
      updateData.leaveTransition = null;
      updateData.activePath = null;
      updateData.keepAlive = 0;
      updateData.hiddenTag = 0;
      updateData.fixedTag = 0;
      updateData.showLink = 1;
      updateData.showParent = 0;
    } else if (
      nextMenuType === 0 &&
      nextName !== existing.name &&
      updateData.name === undefined
    ) {
      updateData.name = nextName;
    }
    if (Object.keys(updateData).length > 0) {
      updateData.updatedAt = new Date();
      await tx
        .update(sysPages)
        .set(updateData)
        .where(eq(sysPages.id, params.id));
    }
  });

  return getMenuById(params.id);
}

export async function deleteMenu(id: number, actor?: AuthenticatedUser) {
  if (actor) {
    assertSystemAdmin(actor);
  }
  const db = await getDb();
  const allPages = await db
    .select({
      id: sysPages.id,
      parentId: sysPages.parentId,
      menuType: sysPages.menuType,
      auths: sysPages.auths,
    })
    .from(sysPages);
  const ids = collectDescendantIds(allPages, id);
  if (ids.length === 0) {
    throw new NotFoundException("Menu not found");
  }

  await db.transaction(async (tx) => {
    await assertRoleHomePagesNotInUse(tx, ids);
    await tx.delete(sysRolePages).where(inArray(sysRolePages.pageId, ids));
    await tx.delete(sysPages).where(inArray(sysPages.id, ids));
  });
}

async function assertRoleHomePagesNotInUse(db: any, pageIds: number[]) {
  if (pageIds.length === 0) return;

  const assignments = await db
    .select({
      roleId: sysRoles.id,
      roleName: sysRoles.name,
      pageId: sysPages.id,
      pageTitle: sysPages.title,
    })
    .from(sysRoles)
    .innerJoin(sysPages, eq(sysRoles.homePageId, sysPages.id))
    .where(inArray(sysRoles.homePageId, pageIds));

  if (assignments.length === 0) return;

  const summary = assignments
    .slice(0, 5)
    .map(
      (item: { roleName: string; pageTitle: string }) =>
        `Role "${item.roleName}" uses page "${item.pageTitle}"`,
    )
    .join("; ");
  const extraCount =
    assignments.length > 5 ? ` (+${assignments.length - 5} more)` : "";

  throw new ConflictException(
    `Menu is assigned as a role home page: ${summary}${extraCount}`,
  );
}

async function assertValidParent(
  db: any,
  parentId: number,
  currentId?: number,
) {
  if (!parentId) return;
  if (currentId && parentId === currentId) {
    throw new BadRequestException("A menu cannot be its own parent");
  }

  const allPages = await db
    .select({
      id: sysPages.id,
      parentId: sysPages.parentId,
      menuType: sysPages.menuType,
    })
    .from(sysPages);
  const parent = allPages.find((p: { id: number }) => p.id === parentId);
  if (!parent) {
    throw new NotFoundException("Parent menu not found");
  }
  if (parent.menuType === 1) {
    throw new BadRequestException("A button cannot be used as a parent menu");
  }
  if (currentId) {
    const descendantIds = collectDescendantIds(allPages, currentId);
    if (descendantIds.includes(parentId)) {
      throw new BadRequestException(
        "Parent menu cannot be the menu itself or one of its descendants",
      );
    }
  }
}

async function assertUniqueRouteFields(
  db: any,
  params: Record<string, any>,
  currentId?: number,
) {
  if (params.menuType === 1) return;
  if (params.name) {
    const rows = await db
      .select({ id: sysPages.id })
      .from(sysPages)
      .where(eq(sysPages.name, params.name))
      .limit(1);
    if (rows[0] && rows[0].id !== currentId) {
      throw new ConflictException("Route name already exists");
    }
  }
  if (params.path) {
    const rows = await db
      .select({ id: sysPages.id })
      .from(sysPages)
      .where(eq(sysPages.path, params.path))
      .limit(1);
    if (rows[0] && rows[0].id !== currentId) {
      throw new ConflictException("Route path already exists");
    }
  }
}

function collectDescendantIds(
  rows: { id: number; parentId: number | null }[],
  rootId: number,
) {
  const childrenMap = new Map<number, number[]>();
  const existingIds = new Set(rows.map((row) => row.id));
  if (!existingIds.has(rootId)) return [];

  for (const row of rows) {
    const parentId = row.parentId ?? 0;
    if (!childrenMap.has(parentId)) childrenMap.set(parentId, []);
    childrenMap.get(parentId)!.push(row.id);
  }

  const result: number[] = [];
  const stack = [rootId];
  while (stack.length > 0) {
    const currentId = stack.pop()!;
    result.push(currentId);
    stack.push(...(childrenMap.get(currentId) || []));
  }
  return result;
}
