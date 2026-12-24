import {
  computed,
  nextTick,
  onBeforeUnmount,
  shallowRef,
  type ComputedRef,
  type Ref,
} from "vue";
import type { MenuItem } from "@/api/system";
import {
  buildMenuSiblingCountMap,
  buildSiblingBlocks,
  canDragMenuRow,
  computeReorderedSiblingIds,
  computeStepReorderSiblingIds,
  resolveDropSlot,
  type MenuDragRowSnapshot,
  type SiblingBlock,
} from "./drag-sort";

export interface DropMarkerCoords {
  x: number;
  y: number;
  width: number;
}

export interface UseMenuDragSortOptions {
  tableRef: Ref<any>;
  flatMenuList: Ref<MenuItem[]>;
  canEditMenus: ComputedRef<boolean>;
  isFiltered: ComputedRef<boolean>;
  onPreviewOrder: (parentId: number, orderedIds: number[]) => void;
  onCommitOrder: (
    parentId: number,
    orderedIds: number[],
    previousFlatMenus: MenuItem[],
  ) => Promise<boolean>;
  onRestoreOrder: (snapshot: MenuItem[]) => void;
  translate: (key: string, params?: Record<string, unknown>) => string;
  formatTitle: (title: string) => string;
}

const MAX_AUTOSCROLL_PX_PER_SEC = 540;
const MAX_EDGE_ZONE_PX = 48;
const ROW_DRAG_THRESHOLD_PX = 5;
const INTERACTIVE_ROW_TARGET_SELECTOR =
  'button, a, input, textarea, select, [role="switch"], .el-switch, .el-button, .el-table__expand-icon';

export function useMenuDragSort(options: UseMenuDragSortOptions) {
  const draggingId = shallowRef<number | null>(null);
  const draggingParentId = shallowRef<number | null>(null);
  const keyboardGrabbedId = shallowRef<number | null>(null);
  const keyboardGrabbedParentId = shallowRef<number | null>(null);
  const isReordering = shallowRef(false);
  const dropMarker = shallowRef<DropMarkerCoords | null>(null);
  const liveAnnouncement = shallowRef("");

  const siblingCountByParent = computed(() =>
    buildMenuSiblingCountMap(options.flatMenuList.value),
  );
  const parentById = computed(() => {
    const map = new Map<number, number>();
    for (const item of options.flatMenuList.value) {
      map.set(item.id, item.parentId ?? 0);
    }
    return map;
  });

  const dropMarkerCssVars = computed<Record<string, string>>(() => {
    const marker = dropMarker.value;
    if (!marker) return {};
    return {
      "--drop-x": `${Math.round(marker.x)}px`,
      "--drop-y": `${Math.round(marker.y)}px`,
      "--drop-w": `${Math.round(marker.width)}px`,
    };
  });

  let announceTimer: number | null = null;
  function announce(text: string) {
    if (announceTimer !== null) {
      window.clearTimeout(announceTimer);
      announceTimer = null;
    }
    liveAnnouncement.value = "";
    announceTimer = window.setTimeout(() => {
      liveAnnouncement.value = text;
      announceTimer = null;
    }, 30);
  }

  function getTableRootEl(): HTMLElement | null {
    const elTable = options.tableRef.value?.getTableRef?.();
    return (elTable?.$el as HTMLElement | undefined) ?? null;
  }

  function getTbodyEl(): HTMLTableSectionElement | null {
    return (
      getTableRootEl()?.querySelector<HTMLTableSectionElement>(
        ".el-table__body-wrapper tbody",
      ) ?? null
    );
  }

  function getScrollContainerEl(): HTMLElement | null {
    const root = getTableRootEl();
    if (!root) return null;
    return (
      root.querySelector<HTMLElement>(
        ".el-table__body-wrapper .el-scrollbar__wrap",
      ) ??
      root.querySelector<HTMLElement>(".el-table__body-wrapper") ??
      null
    );
  }

  function readVisibleRowSnapshots(
    tbody: HTMLTableSectionElement,
  ): MenuDragRowSnapshot[] {
    const rows = tbody.querySelectorAll<HTMLTableRowElement>(
      ":scope > tr.el-table__row",
    );
    const snapshots: MenuDragRowSnapshot[] = [];
    for (const tr of rows) {
      const rect = tr.getBoundingClientRect();
      if (rect.height <= 0) continue;
      const marker = tr.querySelector<HTMLElement>("[data-menu-id]");
      if (!marker) continue;
      const id = Number(marker.dataset.menuId);
      const parentId = Number(marker.dataset.parentId ?? 0);
      const menuType = Number(marker.dataset.menuType ?? 0);
      if (!Number.isSafeInteger(id) || id <= 0) continue;
      snapshots.push({
        id,
        parentId: Number.isSafeInteger(parentId) ? parentId : 0,
        menuType: Number.isSafeInteger(menuType) ? menuType : 0,
        top: rect.top,
        bottom: rect.bottom,
      });
    }
    return snapshots;
  }

  function getSiblingMenuIds(parentId: number): number[] {
    return options.flatMenuList.value
      .filter(
        (item) => item.menuType === 0 && (item.parentId ?? 0) === parentId,
      )
      .map((item) => item.id);
  }

  function canDragRow(row: Pick<MenuItem, "parentId" | "menuType">): boolean {
    return canDragMenuRow(row, {
      canEditMenus: options.canEditMenus.value,
      isFiltered: options.isFiltered.value,
      isSaving: isReordering.value,
      siblingCountByParent: siblingCountByParent.value,
    });
  }

  function getDragDisabledReason(
    row: Pick<MenuItem, "parentId" | "menuType">,
  ): string {
    if (options.isFiltered.value) {
      return options.translate("systemMenu.dragFilteredTip");
    }
    if ((siblingCountByParent.value.get(row.parentId ?? 0) ?? 0) < 2) {
      return options.translate("systemMenu.dragSingleTip");
    }
    return options.translate("systemMenu.dragReorderHint");
  }

  function getRowClassName({ row }: { row: MenuItem }): string {
    const classes: string[] = [];
    if (row.menuType === 1) {
      classes.push("is-menu-button-row");
    } else if (canDragRow(row)) {
      classes.push("is-menu-draggable-row");
    }
    const activeRowId = draggingId.value ?? keyboardGrabbedId.value;
    const activeParentId =
      draggingParentId.value ?? keyboardGrabbedParentId.value;
    if (activeRowId !== null && row.id === activeRowId) {
      classes.push("is-menu-drag-source");
    } else if (
      activeParentId !== null &&
      row.menuType === 0 &&
      (row.parentId ?? 0) === activeParentId
    ) {
      classes.push("is-menu-drag-sibling");
    }
    return classes.join(" ");
  }

  function focusHandle(menuId: number) {
    nextTick(() => {
      const handle = getTableRootEl()?.querySelector<HTMLButtonElement>(
        `button[data-drag-handle-id="${menuId}"]`,
      );
      if (!handle) return;
      handle.closest("tr")?.scrollIntoView({
        block: "nearest",
        inline: "nearest",
      });
      handle.focus({ preventScroll: true });
    });
  }

  // Active pointer drag state
  let activePointerId: number | null = null;
  let activeHandleEl: HTMLElement | null = null;
  let activeSourceRow: MenuItem | null = null;
  let activeBlocks: SiblingBlock[] = [];
  let activeSourceIndex = -1;
  let activeInsertBeforeIndex = -1;
  let lastPointerY = 0;
  let scrollRafId: number | null = null;
  let lastFrameTime = 0;

  let pendingRowDrag: {
    pointerId: number;
    startX: number;
    startY: number;
    row: MenuItem;
    captureEl: HTMLElement;
  } | null = null;

  function clearPendingRowDrag() {
    if (!pendingRowDrag) return;
    pendingRowDrag = null;
    document.removeEventListener("pointermove", handlePendingRowMove);
    document.removeEventListener("pointerup", handlePendingRowEnd);
    document.removeEventListener("pointercancel", handlePendingRowEnd);
  }

  function startActivePointerDrag(
    pointerId: number,
    captureEl: HTMLElement,
    row: MenuItem,
    clientY: number,
  ) {
    activePointerId = pointerId;
    activeHandleEl = captureEl;
    activeSourceRow = row;
    lastPointerY = clientY;
    draggingId.value = row.id;
    draggingParentId.value = row.parentId ?? 0;

    document.documentElement.classList.add("menu-row-dragging");
    try {
      captureEl.setPointerCapture(pointerId);
    } catch {
      /* ignore synthetic pointer events */
    }
    captureEl.addEventListener("lostpointercapture", handleLostPointerCapture);
    document.addEventListener("pointermove", handleDocumentPointerMove);
    document.addEventListener("pointerup", handleDocumentPointerUp);
    document.addEventListener("pointercancel", handleDocumentPointerCancel);
    document.addEventListener("keydown", handleDocumentKeyDown);

    updateDropTarget(clientY);
    lastFrameTime = performance.now();
    scrollRafId = window.requestAnimationFrame(stepAutoScroll);
  }

  function handlePendingRowMove(event: PointerEvent) {
    const pending = pendingRowDrag;
    if (!pending || event.pointerId !== pending.pointerId) return;
    const dx = Math.abs(event.clientX - pending.startX);
    const dy = Math.abs(event.clientY - pending.startY);
    if (dx < ROW_DRAG_THRESHOLD_PX && dy < ROW_DRAG_THRESHOLD_PX) return;
    clearPendingRowDrag();
    if (dx > dy * 1.5) return;
    if (!canDragRow(pending.row)) return;
    window.getSelection()?.removeAllRanges();
    startActivePointerDrag(
      pending.pointerId,
      pending.captureEl,
      pending.row,
      event.clientY,
    );
  }

  function handlePendingRowEnd(event: PointerEvent) {
    if (!pendingRowDrag || event.pointerId !== pendingRowDrag.pointerId) return;
    clearPendingRowDrag();
  }

  function updateDropTarget(clientY: number) {
    if (!activeSourceRow) return;
    const tbody = getTbodyEl();
    if (!tbody) return;
    const sourceParentId = activeSourceRow.parentId ?? 0;
    const snapshots = readVisibleRowSnapshots(tbody);
    const blocks = buildSiblingBlocks(
      snapshots,
      sourceParentId,
      parentById.value,
    );
    const sourceIndex = blocks.findIndex(
      (block) => block.id === activeSourceRow!.id,
    );
    activeBlocks = blocks;
    activeSourceIndex = sourceIndex;

    const slot = resolveDropSlot(clientY, blocks, sourceIndex);
    activeInsertBeforeIndex = slot.insertBeforeIndex;

    if (slot.isNoOp || slot.indicatorY === null) {
      dropMarker.value = null;
      return;
    }

    const container = getScrollContainerEl() ?? tbody;
    const containerRect = container.getBoundingClientRect();
    const clampedIndicatorY = Math.min(
      Math.max(slot.indicatorY, containerRect.top),
      containerRect.bottom,
    );
    dropMarker.value = {
      x: containerRect.left,
      y: clampedIndicatorY,
      width: containerRect.width,
    };
  }

  function stepAutoScroll(now: number) {
    if (activePointerId === null) {
      scrollRafId = null;
      return;
    }
    const container = getScrollContainerEl();
    const dtSeconds =
      lastFrameTime > 0 ? Math.min((now - lastFrameTime) / 1000, 0.05) : 0;
    lastFrameTime = now;

    if (
      container &&
      dtSeconds > 0 &&
      container.scrollHeight > container.clientHeight
    ) {
      const rect = container.getBoundingClientRect();
      const edgeZone = Math.min(MAX_EDGE_ZONE_PX, rect.height / 3);
      let velocity = 0;

      if (lastPointerY < rect.top + edgeZone) {
        const ratio = Math.min(
          1.5,
          (rect.top + edgeZone - lastPointerY) / edgeZone,
        );
        velocity = -ratio * MAX_AUTOSCROLL_PX_PER_SEC;
      } else if (lastPointerY > rect.bottom - edgeZone) {
        const ratio = Math.min(
          1.5,
          (lastPointerY - (rect.bottom - edgeZone)) / edgeZone,
        );
        velocity = ratio * MAX_AUTOSCROLL_PX_PER_SEC;
      }

      if (velocity !== 0) {
        const prevScrollTop = container.scrollTop;
        container.scrollTop += velocity * dtSeconds;
        if (container.scrollTop !== prevScrollTop) {
          updateDropTarget(lastPointerY);
        }
      }
    }

    scrollRafId = window.requestAnimationFrame(stepAutoScroll);
  }

  function cleanupPointerListeners() {
    document.removeEventListener("pointermove", handleDocumentPointerMove);
    document.removeEventListener("pointerup", handleDocumentPointerUp);
    document.removeEventListener("pointercancel", handleDocumentPointerCancel);
    document.removeEventListener("keydown", handleDocumentKeyDown);
    if (activeHandleEl) {
      activeHandleEl.removeEventListener(
        "lostpointercapture",
        handleLostPointerCapture,
      );
      if (
        activePointerId !== null &&
        activeHandleEl.hasPointerCapture?.(activePointerId)
      ) {
        try {
          activeHandleEl.releasePointerCapture(activePointerId);
        } catch {
          /* ignore release errors */
        }
      }
    }
    if (scrollRafId !== null) {
      window.cancelAnimationFrame(scrollRafId);
      scrollRafId = null;
    }
    lastFrameTime = 0;
    document.documentElement.classList.remove("menu-row-dragging");
  }

  async function finishPointerDrag(commit: boolean) {
    const sourceRow = activeSourceRow;
    const blocks = activeBlocks;
    const sourceIndex = activeSourceIndex;
    const insertBeforeIndex = activeInsertBeforeIndex;

    cleanupPointerListeners();
    activePointerId = null;
    activeHandleEl = null;
    activeSourceRow = null;
    activeBlocks = [];
    activeSourceIndex = -1;
    activeInsertBeforeIndex = -1;
    draggingId.value = null;
    draggingParentId.value = null;
    dropMarker.value = null;

    if (!sourceRow) return;

    const title = options.formatTitle(sourceRow.title);
    if (!commit) {
      announce(options.translate("systemMenu.reorderCancelled", { title }));
      return;
    }

    const parentId = sourceRow.parentId ?? 0;
    const allSiblingIds = getSiblingMenuIds(parentId);
    if (blocks.length !== allSiblingIds.length) return;

    const orderedIds = computeReorderedSiblingIds(
      blocks.map((block) => block.id),
      sourceIndex,
      insertBeforeIndex,
    );
    if (!orderedIds) return;

    const previousSnapshot = options.flatMenuList.value.map((item) => ({
      ...item,
    }));
    isReordering.value = true;
    try {
      const saved = await options.onCommitOrder(
        parentId,
        orderedIds,
        previousSnapshot,
      );
      if (saved) {
        const nextPosition = orderedIds.indexOf(sourceRow.id) + 1;
        announce(
          options.translate("systemMenu.reorderMoved", {
            title,
            position: nextPosition,
            total: orderedIds.length,
          }),
        );
      }
    } finally {
      isReordering.value = false;
    }
  }

  function handleDocumentPointerMove(event: PointerEvent) {
    if (event.pointerId !== activePointerId) return;
    lastPointerY = event.clientY;
    updateDropTarget(event.clientY);
  }

  function handleDocumentPointerUp(event: PointerEvent) {
    if (event.pointerId !== activePointerId) return;
    lastPointerY = event.clientY;
    updateDropTarget(event.clientY);
    void finishPointerDrag(true);
  }

  function handleDocumentPointerCancel(event: PointerEvent) {
    if (event.pointerId !== activePointerId) return;
    void finishPointerDrag(false);
  }

  function handleLostPointerCapture() {
    if (activePointerId === null) return;
    void finishPointerDrag(false);
  }

  function handleDocumentKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" && activePointerId !== null) {
      event.preventDefault();
      void finishPointerDrag(false);
    }
  }

  function onHandlePointerDown(event: PointerEvent, row: MenuItem) {
    if (event.button !== 0) return;
    if (activePointerId !== null || keyboardGrabbedId.value !== null) return;
    if (!canDragRow(row)) return;

    const handleEl = event.currentTarget as HTMLElement | null;
    if (!handleEl) return;

    clearPendingRowDrag();
    event.preventDefault();
    startActivePointerDrag(event.pointerId, handleEl, row, event.clientY);
  }

  function onTablePointerDown(event: PointerEvent) {
    if (event.button !== 0 || event.pointerType === "touch") return;
    if (activePointerId !== null || keyboardGrabbedId.value !== null) return;

    const target = event.target as HTMLElement | null;
    if (!target || target.closest(INTERACTIVE_ROW_TARGET_SELECTOR)) return;

    const tr = target.closest<HTMLTableRowElement>("tr.el-table__row");
    if (!tr) return;
    const marker = tr.querySelector<HTMLElement>("[data-menu-id]");
    if (!marker) return;

    const id = Number(marker.dataset.menuId);
    const row = options.flatMenuList.value.find((item) => item.id === id);
    if (!row || row.menuType === 1 || !canDragRow(row)) return;

    clearPendingRowDrag();
    pendingRowDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      row,
      captureEl: tr,
    };
    document.addEventListener("pointermove", handlePendingRowMove);
    document.addEventListener("pointerup", handlePendingRowEnd);
    document.addEventListener("pointercancel", handlePendingRowEnd);
  }

  // Keyboard grab-move-drop + Alt+Arrow reordering
  let keyboardSnapshot: MenuItem[] | null = null;
  let keyboardOriginalIds: number[] = [];
  let suppressKeyboardBlur = false;

  async function commitKeyboardGrab(row: MenuItem) {
    const parentId = row.parentId ?? 0;
    const currentIds = getSiblingMenuIds(parentId);
    const snapshot = keyboardSnapshot;
    const originalIds = keyboardOriginalIds;

    keyboardGrabbedId.value = null;
    keyboardGrabbedParentId.value = null;
    keyboardSnapshot = null;
    keyboardOriginalIds = [];

    if (!snapshot) return;
    const changed =
      currentIds.length === originalIds.length &&
      currentIds.some((id, index) => id !== originalIds[index]);
    if (!changed) return;

    isReordering.value = true;
    try {
      const saved = await options.onCommitOrder(parentId, currentIds, snapshot);
      if (saved) {
        const position = currentIds.indexOf(row.id) + 1;
        announce(
          options.translate("systemMenu.reorderMoved", {
            title: options.formatTitle(row.title),
            position,
            total: currentIds.length,
          }),
        );
      }
    } finally {
      isReordering.value = false;
      focusHandle(row.id);
    }
  }

  function cancelKeyboardGrab(row: MenuItem) {
    const snapshot = keyboardSnapshot;
    keyboardGrabbedId.value = null;
    keyboardGrabbedParentId.value = null;
    keyboardSnapshot = null;
    keyboardOriginalIds = [];
    if (snapshot) {
      suppressKeyboardBlur = true;
      options.onRestoreOrder(snapshot);
      focusHandle(row.id);
      window.setTimeout(() => {
        suppressKeyboardBlur = false;
      }, 60);
    }
    announce(
      options.translate("systemMenu.reorderCancelled", {
        title: options.formatTitle(row.title),
      }),
    );
  }

  async function stepReorderImmediate(row: MenuItem, direction: -1 | 1) {
    if (!canDragRow(row)) return;
    const parentId = row.parentId ?? 0;
    const siblingIds = getSiblingMenuIds(parentId);
    const sourceIndex = siblingIds.indexOf(row.id);
    const nextIds = computeStepReorderSiblingIds(
      siblingIds,
      sourceIndex,
      direction,
    );
    if (!nextIds) return;

    const snapshot = options.flatMenuList.value.map((item) => ({ ...item }));
    isReordering.value = true;
    try {
      const saved = await options.onCommitOrder(parentId, nextIds, snapshot);
      if (saved) {
        const position = nextIds.indexOf(row.id) + 1;
        announce(
          options.translate("systemMenu.reorderMoved", {
            title: options.formatTitle(row.title),
            position,
            total: nextIds.length,
          }),
        );
      }
    } finally {
      isReordering.value = false;
      focusHandle(row.id);
    }
  }

  function onHandleKeyDown(event: KeyboardEvent, row: MenuItem) {
    if (activePointerId !== null) return;
    const isGrabbed = keyboardGrabbedId.value === row.id;

    if (
      !isGrabbed &&
      event.altKey &&
      (event.key === "ArrowUp" || event.key === "ArrowDown")
    ) {
      event.preventDefault();
      void stepReorderImmediate(row, event.key === "ArrowUp" ? -1 : 1);
      return;
    }

    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      if (isGrabbed) {
        void commitKeyboardGrab(row);
        return;
      }
      if (!canDragRow(row)) return;
      const parentId = row.parentId ?? 0;
      keyboardGrabbedId.value = row.id;
      keyboardGrabbedParentId.value = parentId;
      keyboardSnapshot = options.flatMenuList.value.map((item) => ({
        ...item,
      }));
      keyboardOriginalIds = getSiblingMenuIds(parentId);
      announce(
        options.translate("systemMenu.reorderGrabbed", {
          title: options.formatTitle(row.title),
        }),
      );
      return;
    }

    if (!isGrabbed) return;

    if (event.key === "Escape") {
      event.preventDefault();
      cancelKeyboardGrab(row);
      return;
    }

    if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      event.preventDefault();
      const parentId = row.parentId ?? 0;
      const siblingIds = getSiblingMenuIds(parentId);
      const sourceIndex = siblingIds.indexOf(row.id);
      const nextIds = computeStepReorderSiblingIds(
        siblingIds,
        sourceIndex,
        event.key === "ArrowUp" ? -1 : 1,
      );
      if (!nextIds) return;
      suppressKeyboardBlur = true;
      options.onPreviewOrder(parentId, nextIds);
      focusHandle(row.id);
      window.setTimeout(() => {
        suppressKeyboardBlur = false;
      }, 60);
      announce(
        options.translate("systemMenu.reorderMoved", {
          title: options.formatTitle(row.title),
          position: nextIds.indexOf(row.id) + 1,
          total: nextIds.length,
        }),
      );
    }
  }

  function onHandleBlur(row: MenuItem) {
    if (suppressKeyboardBlur) return;
    if (keyboardGrabbedId.value === row.id) {
      void commitKeyboardGrab(row);
    }
  }

  onBeforeUnmount(() => {
    clearPendingRowDrag();
    cleanupPointerListeners();
    if (announceTimer !== null) {
      window.clearTimeout(announceTimer);
      announceTimer = null;
    }
  });

  return {
    draggingId,
    keyboardGrabbedId,
    isReordering,
    dropMarker,
    dropMarkerCssVars,
    liveAnnouncement,
    canDragRow,
    getDragDisabledReason,
    getRowClassName,
    onHandlePointerDown,
    onTablePointerDown,
    onHandleKeyDown,
    onHandleBlur,
  };
}
