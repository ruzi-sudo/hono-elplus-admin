import assert from "node:assert/strict";
import test from "node:test";
import { collectDescendantIds } from "../../src/service/menu-graph.ts";

test("collectDescendantIds terminates and returns each node once for cyclic data", () => {
  assert.deepEqual(
    collectDescendantIds(
      [
        { id: 1, parentId: 0 },
        { id: 2, parentId: 1 },
        { id: 3, parentId: 2 },
        { id: 1, parentId: 3 }
      ],
      1
    ),
    [1, 2, 3]
  );
});
