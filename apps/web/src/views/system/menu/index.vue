<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useMenu } from "./utils/hook";
import { useUserStoreHook } from "@/store/modules/user";
import { transformI18n } from "@/plugins/i18n";
import { PureTableBar } from "@/components/RePureTableBar";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";

import Delete from "~icons/ep/delete";
import EditPen from "~icons/ep/edit-pen";
import Refresh from "~icons/ep/refresh";
import AddFill from "~icons/ri/add-circle-line";

defineOptions({
  name: "SystemMenu",
});

const { t } = useI18n();
const isAdmin = computed(() => useUserStoreHook().role === "admin");
const formRef = ref();
const tableRef = ref();
const {
  form,
  loading,
  columns,
  dataList,
  canEditMenus,
  isReordering,
  dropMarker,
  dropMarkerCssVars,
  liveAnnouncement,
  getRowClassName,
  onTablePointerDown,
  onSearch,
  resetForm,
  openDialog,
  handleDelete,
} = useMenu(tableRef);

function onFullscreen() {
  // 重置表格高度
  tableRef.value.setAdaptive();
}
</script>

<template>
  <div class="main">
    <el-form
      ref="formRef"
      :inline="true"
      :model="form"
      class="search-form bg-bg_color w-full pl-8 pt-3 overflow-auto"
    >
      <el-form-item :label="t('systemMenu.menuNameLabel')" prop="title">
        <el-input
          v-model="form.title"
          :placeholder="t('systemMenu.menuNamePlaceholder')"
          clearable
          class="w-45!"
        />
      </el-form-item>
      <el-form-item>
        <el-button
          type="primary"
          :icon="useRenderIcon('ri/search-line')"
          :loading="loading"
          @click="onSearch"
        >
          {{ t("common.search") }}
        </el-button>
        <el-button :icon="useRenderIcon(Refresh)" @click="resetForm(formRef)">
          {{ t("common.reset") }}
        </el-button>
      </el-form-item>
    </el-form>

    <div
      class="menu-table-shell"
      :data-drop="dropMarker ? '' : undefined"
      :style="dropMarkerCssVars"
      @pointerdown="onTablePointerDown"
    >
      <p class="menu-sr-only" role="status">{{ liveAnnouncement }}</p>
      <PureTableBar
        :title="t('systemMenu.title')"
        :columns="columns"
        :isExpandAll="false"
        :tableRef="tableRef?.getTableRef()"
        @refresh="onSearch"
        @fullscreen="onFullscreen"
      >
        <template #title>
          <div class="flex items-center gap-3 min-w-0">
            <p class="font-bold truncate">{{ t("systemMenu.title") }}</p>
            <span
              v-if="canEditMenus"
              class="text-xs text-(--el-text-color-secondary) truncate"
            >
              {{ t("systemMenu.dragReorderHint") }}
            </span>
          </div>
        </template>
        <template #buttons>
          <Auth v-if="isAdmin" value="system-menu:add">
            <el-button
              type="primary"
              :icon="useRenderIcon(AddFill)"
              @click="openDialog()"
            >
              {{ t("systemMenu.addMenu") }}
            </el-button>
          </Auth>
        </template>
        <template v-slot="{ size, dynamicColumns }">
          <pure-table
            ref="tableRef"
            adaptive
            :adaptiveConfig="{ offsetBottom: 45 }"
            align-whole="center"
            row-key="id"
            :row-class-name="getRowClassName"
            showOverflowTooltip
            table-layout="auto"
            :loading="loading || isReordering"
            :size="size"
            :data="dataList"
            :columns="dynamicColumns"
            :header-cell-style="{
              background: 'var(--el-fill-color-light)',
              color: 'var(--el-text-color-primary)',
            }"
          >
            <template #operation="{ row }">
              <Auth v-if="isAdmin" value="system-menu:edit">
                <el-button
                  class="reset-margin"
                  link
                  type="primary"
                  :size="size"
                  :icon="useRenderIcon(EditPen)"
                  @click="openDialog('edit', row)"
                >
                  {{ t("common.edit") }}
                </el-button>
              </Auth>
              <Auth v-if="isAdmin" value="system-menu:add-child">
                <el-button
                  v-show="row.menuType !== 1"
                  class="reset-margin"
                  link
                  type="primary"
                  :size="size"
                  :icon="useRenderIcon(AddFill)"
                  @click="openDialog('add', { parentId: row.id } as any)"
                >
                  {{ t("common.add") }}
                </el-button>
              </Auth>
              <Auth v-if="isAdmin" value="system-menu:delete">
                <el-popconfirm
                  :title="
                    t('systemMenu.confirmDeleteRow', {
                      title: transformI18n(row.title),
                      warn:
                        row?.children?.length > 0
                          ? t('systemMenu.confirmDeleteChildrenWarn')
                          : '',
                    })
                  "
                  @confirm="handleDelete(row)"
                >
                  <template #reference>
                    <el-button
                      class="reset-margin"
                      link
                      type="primary"
                      :size="size"
                      :icon="useRenderIcon(Delete)"
                    >
                      {{ t("common.delete") }}
                    </el-button>
                  </template>
                </el-popconfirm>
              </Auth>
            </template>
          </pure-table>
        </template>
      </PureTableBar>
    </div>
  </div>
</template>

<style lang="scss" scoped>
:deep(.el-table__inner-wrapper::before) {
  height: 0;
}

.main-content {
  margin: 24px 24px 0 !important;
}

.search-form {
  :deep(.el-form-item) {
    margin-bottom: 12px;
  }
}

.menu-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  overflow: hidden;
  white-space: nowrap;
  clip-path: inset(50%);
}

.menu-table-shell {
  --drop-marker-color: var(--el-color-primary);
  --drop-line-size: 2px;
  --drop-ring-size: 8px;
}

.menu-table-shell[data-drop]::before,
.menu-table-shell[data-drop]::after {
  position: fixed;
  z-index: 2050;
  pointer-events: none;
  content: "";
}

.menu-table-shell[data-drop]::before {
  top: calc(var(--drop-y) - var(--drop-ring-size) / 2);
  left: var(--drop-x);
  width: var(--drop-ring-size);
  height: var(--drop-ring-size);
  background: var(--el-bg-color);
  border: var(--drop-line-size) solid var(--drop-marker-color);
  border-radius: 9999px;
}

.menu-table-shell[data-drop]::after {
  top: calc(var(--drop-y) - var(--drop-line-size) / 2);
  left: calc(var(--drop-x) + var(--drop-ring-size));
  width: calc(var(--drop-w) - var(--drop-ring-size));
  height: var(--drop-line-size);
  background: var(--drop-marker-color);
  border-radius: 9999px;
}

@media (forced-colors: active) {
  .menu-table-shell {
    --drop-marker-color: Highlight;
  }
}

:deep(.menu-drag-handle) {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 22px;
  height: 22px;
  padding: 0;
  margin-right: 6px;
  color: var(--el-text-color-secondary);
  touch-action: none;
  user-select: none;
  background: transparent;
  border: 0;
  border-radius: 4px;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

:deep(.menu-drag-handle.is-draggable) {
  cursor: grab;
}

:deep(.menu-drag-handle.is-draggable:is(:hover, :focus-visible)) {
  color: var(--el-color-primary);
  outline: none;
  background: var(--el-color-primary-light-9);
}

:deep(.menu-drag-handle.is-grabbed) {
  color: #fff;
  background: var(--el-color-primary);
}

:deep(.menu-drag-handle.is-disabled) {
  cursor: not-allowed;
  opacity: 0.35;
}

:deep(tr.el-table__row.is-menu-draggable-row) {
  cursor: grab;
}

:deep(tr.el-table__row.is-menu-button-row) {
  cursor: default;
}

:deep(tr.el-table__row:has(.menu-drag-handle:focus-visible)) {
  outline: 2px solid var(--el-color-primary);
  outline-offset: -2px;
}

:deep(tr.el-table__row.is-menu-drag-source > td.el-table__cell) {
  background-color: var(--el-color-primary-light-9) !important;
  opacity: 0.85;
}

:deep(tr.el-table__row.is-menu-drag-sibling > td.el-table__cell:first-child) {
  box-shadow: inset 3px 0 0 var(--el-color-primary-light-5);
}

@media (prefers-reduced-motion: reduce) {
  :deep(.menu-drag-handle) {
    transition: none;
  }
}
</style>

<style lang="scss">
html.menu-row-dragging,
html.menu-row-dragging * {
  cursor: grabbing !important;
  user-select: none !important;
}
</style>
