/** Returns a menu node and all descendants once, even if stored data contains a cycle. */
export function collectDescendantIds(
  rows: { id: number; parentId: number | null }[],
  rootId: number
): number[] {
  const childrenMap = new Map<number, number[]>();
  const existingIds = new Set(rows.map(row => row.id));
  if (!existingIds.has(rootId)) return [];

  for (const row of rows) {
    const parentId = row.parentId ?? 0;
    if (!childrenMap.has(parentId)) childrenMap.set(parentId, []);
    childrenMap.get(parentId)!.push(row.id);
  }

  const result: number[] = [];
  const stack = [rootId];
  const visited = new Set<number>();
  while (stack.length > 0) {
    const currentId = stack.pop()!;
    if (visited.has(currentId)) continue;
    visited.add(currentId);
    result.push(currentId);
    stack.push(...(childrenMap.get(currentId) || []));
  }
  return result;
}
