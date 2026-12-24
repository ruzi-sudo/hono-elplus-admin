export interface MenuDragNode {
  id: number;
  parentId: number;
  menuType: number;
  rank: number | null;
}

export interface MenuDragRowSnapshot {
  id: number;
  parentId: number;
  menuType: number;
  top: number;
  bottom: number;
}

export interface SiblingBlock {
  id: number;
  parentId: number;
  top: number;
  bottom: number;
  midpoint: number;
}

export interface DropSlotResult {
  isNoOp: boolean;
  insertBeforeIndex: number;
  indicatorY: number | null;
}

export function buildMenuSiblingCountMap(
  flatMenus: ReadonlyArray<Pick<MenuDragNode, "parentId" | "menuType">>,
): Map<number, number> {
  const counts = new Map<number, number>();
  for (const item of flatMenus) {
    if (item.menuType === 1) continue;
    const parentId = item.parentId ?? 0;
    counts.set(parentId, (counts.get(parentId) ?? 0) + 1);
  }
  return counts;
}

export function canDragMenuRow(
  row: Pick<MenuDragNode, "parentId" | "menuType">,
  options: {
    canEditMenus: boolean;
    isFiltered: boolean;
    isSaving: boolean;
    siblingCountByParent: ReadonlyMap<number, number>;
  },
): boolean {
  if (!options.canEditMenus || options.isFiltered || options.isSaving) {
    return false;
  }
  if (row.menuType === 1) return false;
  return (options.siblingCountByParent.get(row.parentId ?? 0) ?? 0) >= 2;
}

export function isDescendantOf(
  nodeId: number,
  ancestorId: number,
  parentById: ReadonlyMap<number, number>,
): boolean {
  let cursor = parentById.get(nodeId);
  const visited = new Set<number>([nodeId]);
  while (cursor !== undefined && cursor !== 0) {
    if (cursor === ancestorId) return true;
    if (visited.has(cursor)) return false;
    visited.add(cursor);
    cursor = parentById.get(cursor);
  }
  return false;
}

/**
 * Collect contiguous visual blocks for menu siblings sharing `sourceParentId`.
 * Each sibling block includes its visible expanded descendants so dragging a
 * parent menu moves cleanly over whole subtrees and never drops inside another
 * parent or among button rows.
 */
export function buildSiblingBlocks(
  visibleRows: readonly MenuDragRowSnapshot[],
  sourceParentId: number,
  parentById: ReadonlyMap<number, number>,
): SiblingBlock[] {
  const blocks: SiblingBlock[] = [];
  for (let i = 0; i < visibleRows.length; i += 1) {
    const row = visibleRows[i];
    if (row.menuType === 1 || row.parentId !== sourceParentId) continue;

    let top = row.top;
    let bottom = row.bottom;
    let cursor = i + 1;
    while (
      cursor < visibleRows.length &&
      isDescendantOf(visibleRows[cursor].id, row.id, parentById)
    ) {
      top = Math.min(top, visibleRows[cursor].top);
      bottom = Math.max(bottom, visibleRows[cursor].bottom);
      cursor += 1;
    }

    blocks.push({
      id: row.id,
      parentId: sourceParentId,
      top,
      bottom,
      midpoint: (top + bottom) / 2,
    });
  }
  return blocks;
}

/**
 * Resolve drop position strictly clamped inside the sibling blocks' vertical
 * bounds so a dragged menu can never escape its owning parent level.
 */
export function resolveDropSlot(
  pointerY: number,
  blocks: readonly SiblingBlock[],
  sourceIndex: number,
): DropSlotResult {
  if (blocks.length < 2 || sourceIndex < 0 || sourceIndex >= blocks.length) {
    return { isNoOp: true, insertBeforeIndex: sourceIndex, indicatorY: null };
  }

  const minTop = blocks[0].top;
  const maxBottom = blocks[blocks.length - 1].bottom;
  const clampedY = Math.min(Math.max(pointerY, minTop), maxBottom);

  let insertBeforeIndex = blocks.findIndex(
    (block) => clampedY < block.midpoint,
  );
  if (insertBeforeIndex === -1) {
    insertBeforeIndex = blocks.length;
  }

  if (
    insertBeforeIndex === sourceIndex ||
    insertBeforeIndex === sourceIndex + 1
  ) {
    return { isNoOp: true, insertBeforeIndex, indicatorY: null };
  }

  let indicatorY: number;
  if (insertBeforeIndex === 0) {
    indicatorY = blocks[0].top;
  } else if (insertBeforeIndex === blocks.length) {
    indicatorY = blocks[blocks.length - 1].bottom;
  } else {
    indicatorY =
      (blocks[insertBeforeIndex - 1].bottom + blocks[insertBeforeIndex].top) /
      2;
  }

  return {
    isNoOp: false,
    insertBeforeIndex,
    indicatorY,
  };
}

export function computeReorderedSiblingIds(
  siblingIds: readonly number[],
  sourceIndex: number,
  insertBeforeIndex: number,
): number[] | null {
  if (
    siblingIds.length < 2 ||
    sourceIndex < 0 ||
    sourceIndex >= siblingIds.length ||
    insertBeforeIndex < 0 ||
    insertBeforeIndex > siblingIds.length ||
    insertBeforeIndex === sourceIndex ||
    insertBeforeIndex === sourceIndex + 1
  ) {
    return null;
  }

  const next = [...siblingIds];
  const [moved] = next.splice(sourceIndex, 1);
  const targetIndex =
    insertBeforeIndex > sourceIndex ? insertBeforeIndex - 1 : insertBeforeIndex;
  next.splice(targetIndex, 0, moved);
  return next;
}

export function computeStepReorderSiblingIds(
  siblingIds: readonly number[],
  sourceIndex: number,
  direction: -1 | 1,
): number[] | null {
  const targetIndex = sourceIndex + direction;
  if (
    siblingIds.length < 2 ||
    sourceIndex < 0 ||
    sourceIndex >= siblingIds.length ||
    targetIndex < 0 ||
    targetIndex >= siblingIds.length
  ) {
    return null;
  }

  const next = [...siblingIds];
  const [moved] = next.splice(sourceIndex, 1);
  next.splice(targetIndex, 0, moved);
  return next;
}

export function computeSiblingMenuRank(
  parentId: number,
  index: number,
): number {
  return parentId === 0 ? index : index + 1;
}

export function applySiblingReorder<T extends MenuDragNode>(
  flatMenus: readonly T[],
  parentId: number,
  orderedIds: readonly number[],
): T[] {
  const rankById = new Map<number, number>();
  orderedIds.forEach((id, index) => {
    rankById.set(id, computeSiblingMenuRank(parentId, index));
  });

  const updated = flatMenus.map((item) => {
    if (item.menuType === 0 && (item.parentId ?? 0) === parentId) {
      const nextRank = rankById.get(item.id);
      if (nextRank !== undefined) {
        return { ...item, rank: nextRank };
      }
    }
    return { ...item };
  });

  updated.sort((a, b) => {
    const parentDiff = (a.parentId ?? 0) - (b.parentId ?? 0);
    if (parentDiff !== 0) return parentDiff;
    const typeDiff = (a.menuType ?? 0) - (b.menuType ?? 0);
    if (typeDiff !== 0) return typeDiff;
    const rankDiff = (a.rank ?? 99) - (b.rank ?? 99);
    if (rankDiff !== 0) return rankDiff;
    return a.id - b.id;
  });

  return updated;
}
