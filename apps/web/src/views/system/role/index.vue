<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useRole } from "./utils/hook";
import { ref, computed, nextTick, onMounted } from "vue";
import { PureTableBar } from "@/components/RePureTableBar";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import {
  delay,
  subBefore,
  deviceDetection,
  useResizeObserver,
} from "@pureadmin/utils";

import Delete from "~icons/ep/delete";
import EditPen from "~icons/ep/edit-pen";
import Refresh from "~icons/ep/refresh";
import Menu from "~icons/ep/menu";
import AddFill from "~icons/ri/add-circle-line";
import Close from "~icons/ep/close";
import Check from "~icons/ep/check";

defineOptions({
  name: "SystemRole",
});

const { t } = useI18n();

const iconClass = computed(() => {
  return [
    "size-5.5",
    "flex-c",
    "outline-hidden",
    "rounded-sm",
    "cursor-pointer",
    "transition-colors",
    "hover:bg-[#0000000f]",
    "dark:hover:bg-[#ffffff1f]",
    "dark:hover:text-[#ffffffd9]",
  ];
});

const treeRef = ref();
const formRef = ref();
const tableRef = ref();
const contentRef = ref();
const treeHeight = ref();

const {
  form,
  isShow,
  curRow,
  loading,
  menuLoading,
  menuError,
  menuReady,
  menuSaving,
  menuTab,
  columns,
  rowStyle,
  dataList,
  treeData,
  treeProps,
  homePageId,
  homePageOptions,
  isLinkage,
  pagination,
  isExpandAll,
  isSelectAll,
  treeSearchValue,
  onSearch,
  resetForm,
  openDialog,
  handleMenu,
  handleTreeCheck,
  handleSave,
  handleDelete,
  isRoleLockedForActor,
  canInspectRoleMenu,
  filterMethod,
  transformI18n,
  onQueryChanged,
  handleSizeChange,
  handleCurrentChange,
  handleSortChange,
} = useRole(treeRef);

onMounted(() => {
  useResizeObserver(contentRef, async () => {
    await nextTick();
    delay(60).then(() => {
      if (!tableRef.value) return;
      treeHeight.value = parseFloat(
        subBefore(
          tableRef.value.getTableDoms().tableWrapper.style.height,
          "px",
        ),
      );
    });
  });
});
</script>

<template>
  <div class="main">
    <el-form
      ref="formRef"
      :inline="true"
      :model="form"
      class="search-form bg-bg_color w-full pl-8 pt-3 overflow-auto"
    >
      <el-form-item :label="t('systemRole.roleNameLabel')" prop="name">
        <el-input
          v-model="form.name"
          :placeholder="t('systemRole.roleNamePlaceholder')"
          clearable
          class="w-45!"
        />
      </el-form-item>
      <el-form-item :label="t('systemRole.roleCodeLabel')" prop="code">
        <el-select
          v-model="form.code"
          :placeholder="t('systemRole.roleCodeFilterPlaceholder')"
          clearable
          filterable
          allow-create
          default-first-option
          multiple
          collapse-tags
          class="w-45!"
        >
          <el-option label="admin" value="admin" />
          <el-option label="common" value="common" />
        </el-select>
      </el-form-item>
      <el-form-item :label="t('systemRole.statusLabel')" prop="status">
        <el-select
          v-model="form.status"
          :placeholder="t('systemRole.statusPlaceholder')"
          clearable
          class="w-45!"
        >
          <el-option :label="t('common.statusEnabled')" value="1" />
          <el-option :label="t('common.statusDisabled')" value="0" />
        </el-select>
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
      ref="contentRef"
      :class="['flex', deviceDetection() ? 'flex-wrap' : '']"
    >
      <PureTableBar
        :class="[isShow && !deviceDetection() ? 'w-[60vw]!' : 'w-full']"
        style="transition: width 220ms cubic-bezier(0.4, 0, 0.2, 1)"
        :title="t('systemRole.title')"
        :columns="columns"
        @refresh="onSearch"
      >
        <template #buttons>
          <Auth value="system-role:add">
            <el-button
              type="primary"
              :icon="useRenderIcon(AddFill)"
              @click="openDialog()"
            >
              {{ t("systemRole.addRole") }}
            </el-button>
          </Auth>
        </template>
        <template v-slot="{ size, dynamicColumns }">
          <pure-table
            ref="tableRef"
            align-whole="center"
            showOverflowTooltip
            table-layout="auto"
            :loading="loading"
            :size="size"
            adaptive
            :row-style="rowStyle"
            :adaptiveConfig="{ offsetBottom: 108 }"
            :data="dataList"
            :columns="dynamicColumns"
            :pagination="{ ...pagination, size }"
            :header-cell-style="{
              background: 'var(--el-fill-color-light)',
              color: 'var(--el-text-color-primary)',
            }"
            @page-size-change="handleSizeChange"
            @page-current-change="handleCurrentChange"
            @sort-change="handleSortChange"
          >
            <template #operation="{ row }">
              <Auth value="system-role:edit">
                <el-button
                  class="reset-margin"
                  link
                  type="primary"
                  :size="size"
                  :icon="useRenderIcon(EditPen)"
                  :disabled="isRoleLockedForActor(row)"
                  @click="openDialog('edit', row)"
                >
                  {{ t("common.edit") }}
                </el-button>
              </Auth>
              <Auth value="system-role:delete">
                <el-popconfirm
                  :title="t('systemRole.confirmDeleteRow', { name: row.name })"
                  @confirm="handleDelete(row)"
                >
                  <template #reference>
                    <el-button
                      class="reset-margin"
                      link
                      type="primary"
                      :size="size"
                      :disabled="isRoleLockedForActor(row)"
                      :icon="useRenderIcon(Delete)"
                    >
                      {{ t("common.delete") }}
                    </el-button>
                  </template>
                </el-popconfirm>
              </Auth>
              <Auth value="system-role:configure-permission">
                <el-button
                  class="reset-margin"
                  link
                  type="primary"
                  :size="size"
                  :disabled="!canInspectRoleMenu(row)"
                  :icon="useRenderIcon(Menu)"
                  @click="handleMenu(row)"
                >
                  {{ t("systemRole.permission") }}
                </el-button>
              </Auth>
            </template>
          </pure-table>
        </template>
      </PureTableBar>

      <div
        v-if="isShow"
        class="min-w-[calc(100vw-60vw-var(--pure-sidebar-width,260px)-58px)]! w-full mt-2 px-2 pb-2 bg-bg_color ml-2 overflow-auto"
      >
        <div class="flex justify-between w-full px-3 pt-5 pb-4">
          <div class="flex">
            <span :class="iconClass">
              <IconifyIconOffline
                v-tippy="{
                  content: t('buttons.pureClose'),
                }"
                class="dark:text-white"
                width="18px"
                height="18px"
                :icon="Close"
                @click="handleMenu()"
              />
            </span>
            <Auth value="system-role:save-permission">
              <el-button
                class="ml-2"
                link
                type="primary"
                :title="t('systemRole.savePermissionConfig')"
                :aria-label="t('systemRole.savePermissionConfig')"
                :icon="useRenderIcon(Check)"
                :disabled="
                  !menuReady || menuSaving || isRoleLockedForActor(curRow)
                "
                @click="handleSave"
              />
            </Auth>
          </div>
          <p class="font-bold truncate">
            {{ t("systemRole.permissionConfigTitle") }}
            {{ curRow?.name ? ` (${curRow.name})` : "" }}
          </p>
        </div>
        <el-alert
          v-if="curRow?.code === 'admin' || curRow?.code === 'common'"
          :title="t('systemRole.builtInReadOnlyNotice')"
          type="info"
          show-icon
          :closable="false"
          class="mb-2"
        />
        <el-alert v-if="menuError" :title="menuError" type="error" show-icon>
          <el-button link type="primary" @click="handleMenu(curRow)">
            {{ t("common.retry") }}
          </el-button>
        </el-alert>
        <el-skeleton v-if="menuLoading" :rows="4" animated />
        <el-tabs
          v-show="menuReady"
          v-model="menuTab"
          v-loading="menuSaving"
          stretch
        >
          <el-tab-pane :label="t('systemRole.pageAndButtonTab')" name="menu">
            <el-input
              v-model="treeSearchValue"
              :placeholder="t('systemRole.searchMenuPlaceholder')"
              class="mb-1"
              clearable
              @input="onQueryChanged"
            />
            <div class="flex flex-wrap">
              <el-checkbox
                v-model="isExpandAll"
                :label="t('systemRole.expandCollapse')"
              />
              <el-checkbox
                v-model="isSelectAll"
                :label="t('systemRole.selectAllToggle')"
              />
              <el-checkbox
                v-model="isLinkage"
                :label="t('systemRole.parentChildLinkage')"
              />
            </div>
            <el-tree-v2
              ref="treeRef"
              show-checkbox
              :data="treeData"
              :props="treeProps"
              :height="treeHeight"
              :check-strictly="!isLinkage"
              :filter-method="filterMethod"
              @check="handleTreeCheck"
            >
              <template #default="{ node }">
                <span>{{ transformI18n(node.label) }}</span>
              </template>
            </el-tree-v2>
          </el-tab-pane>
          <el-tab-pane :label="t('systemRole.roleHomeTab')" name="home">
            <el-form label-position="top" class="pt-2">
              <el-form-item :label="t('systemRole.loginHomePage')">
                <el-select
                  v-if="homePageOptions.length > 0"
                  v-model="homePageId"
                  class="w-full"
                  clearable
                  filterable
                  :placeholder="t('systemRole.selectHomePage')"
                >
                  <el-option
                    v-for="item in homePageOptions"
                    :key="item.id"
                    :label="transformI18n(item.title)"
                    :value="item.id"
                  >
                    <div class="flex-bc gap-3">
                      <span>{{ transformI18n(item.title) }}</span>
                      <span class="text-xs text-text_color_disabled truncate">
                        {{ item.path }}
                      </span>
                    </div>
                  </el-option>
                </el-select>
                <el-empty
                  v-else
                  class="w-full py-6"
                  :description="t('systemRole.noAvailablePages')"
                  :image-size="72"
                />
              </el-form-item>
            </el-form>
          </el-tab-pane>
        </el-tabs>
      </div>
    </div>
  </div>
</template>

<style lang="scss" scoped>
:deep(.el-dropdown-menu__item i) {
  margin: 0;
}

.main-content {
  margin: 24px 24px 0 !important;
}

.search-form {
  :deep(.el-form-item) {
    margin-bottom: 12px;
  }
}
</style>
