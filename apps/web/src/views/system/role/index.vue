<script setup lang="ts">
import { useI18n } from "vue-i18n";
const { t } = useI18n();
import { useRole } from "./utils/hook";
import { ref, computed, nextTick, onMounted } from "vue";
import { PureTableBar } from "@/components/RePureTableBar";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import { delay, subBefore, deviceDetection, useResizeObserver } from "@pureadmin/utils";

// import Database from "~icons/ri/database-2-line";
// import More from "~icons/ep/more-filled";
import Delete from "~icons/ep/delete";
import EditPen from "~icons/ep/edit-pen";
import Refresh from "~icons/ep/refresh";
import Menu from "~icons/ep/menu";
import AddFill from "~icons/ri/add-circle-line";
import Close from "~icons/ep/close";
import Check from "~icons/ep/check";

defineOptions({
  name: "SystemRole"
});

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
    "dark:hover:text-[#ffffffd9]"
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
  // buttonClass,
  onSearch,
  resetForm,
  openDialog,
  handleMenu,
  handleTreeCheck,
  handleSave,
  handleDelete,
  filterMethod,
  transformI18n,
  onQueryChanged,
  // handleDatabase,
  handleSizeChange,
  handleCurrentChange,
  handleSortChange
} = useRole(treeRef);

onMounted(() => {
  useResizeObserver(contentRef, async () => {
    await nextTick();
    delay(60).then(() => {
      if (!tableRef.value) return;
      treeHeight.value = parseFloat(
        subBefore(tableRef.value.getTableDoms().tableWrapper.style.height, "px")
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
      <el-form-item :label="t('system.role.name')" prop="name">
        <el-input
          v-model="form.name"
          :placeholder="t('system.role.enterName')"
          clearable
          class="w-45!"
        />
      </el-form-item>
      <el-form-item :label="t('system.role.code')" prop="code">
        <el-select
          v-model="form.code"
          :placeholder="t('system.role.selectCode')"
          clearable
          multiple
          collapse-tags
          class="w-45!"
        >
          <el-option label="admin" value="admin" />
          <el-option label="common" value="common" />
        </el-select>
      </el-form-item>
      <el-form-item :label="t('system.common.status')" prop="status">
        <el-select
          v-model="form.status"
          :placeholder="t('system.common.selectStatus')"
          clearable
          class="w-45!"
        >
          <el-option :label="t('system.common.enabled')" value="1" />
          <el-option :label="t('system.common.disabled')" value="0" />
        </el-select>
      </el-form-item>
      <el-form-item>
        <el-button
          type="primary"
          :icon="useRenderIcon('ri/search-line')"
          :loading="loading"
          @click="onSearch"
        >
          {{ t("system.common.search") }}
        </el-button>
        <el-button :icon="useRenderIcon(Refresh)" @click="resetForm(formRef)">
          {{ t("system.common.reset") }}
        </el-button>
      </el-form-item>
    </el-form>

    <div ref="contentRef" :class="['flex', deviceDetection() ? 'flex-wrap' : '']">
      <PureTableBar
        :class="[isShow && !deviceDetection() ? 'w-[60vw]!' : 'w-full']"
        style="transition: width 220ms cubic-bezier(0.4, 0, 0.2, 1)"
        :title="t('system.role.management')"
        :columns="columns"
        @refresh="onSearch"
      >
        <template #buttons>
          <Auth value="system-role:add">
            <el-button type="primary" :icon="useRenderIcon(AddFill)" @click="openDialog()">
              {{ t("system.role.add") }}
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
              color: 'var(--el-text-color-primary)'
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
                  :disabled="row.code === 'admin' || row.code === 'common'"
                  @click="openDialog('edit', row)"
                >
                  {{ t("system.common.edit") }}
                </el-button>
              </Auth>
              <Auth value="system-role:delete">
                <el-popconfirm
                  :title="t('system.role.confirmDelete', { name: row.name })"
                  @confirm="handleDelete(row)"
                >
                  <template #reference>
                    <el-button
                      class="reset-margin"
                      link
                      type="primary"
                      :size="size"
                      :disabled="row.code === 'admin' || row.code === 'common'"
                      :icon="useRenderIcon(Delete)"
                    >
                      {{ t("system.common.delete") }}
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
                  :icon="useRenderIcon(Menu)"
                  @click="handleMenu(row)"
                >
                  {{ t("system.role.permissions") }}
                </el-button>
              </Auth>
              <!-- <el-dropdown>
              <el-button
                class="ml-3 mt-[2px]"
                link
                type="primary"
                :size="size"
                :icon="useRenderIcon(More)"
              />
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item>
                    <el-button
                      :class="buttonClass"
                      link
                      type="primary"
                      :size="size"
                      :icon="useRenderIcon(Menu)"
                      @click="handleMenu"
                    >
                      {{ t('system.role.menuPermissions') }}
                    </el-button>
                  </el-dropdown-item>
                  <el-dropdown-item>
                    <el-button
                      :class="buttonClass"
                      link
                      type="primary"
                      :size="size"
                      :icon="useRenderIcon(Database)"
                      @click="handleDatabase"
                    >
                      {{ t('system.role.dataPermissions') }}
                    </el-button>
                  </el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown> -->
            </template>
          </pure-table>
        </template>
      </PureTableBar>

      <div
        v-if="isShow"
        class="min-w-[calc(100vw-60vw-268px)]! w-full mt-2 px-2 pb-2 bg-bg_color ml-2 overflow-auto"
      >
        <div class="flex justify-between w-full px-3 pt-5 pb-4">
          <div class="flex">
            <span :class="iconClass">
              <IconifyIconOffline
                v-tippy="{
                  content: t('system.common.close')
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
                :title="t('system.role.savePermissions')"
                :aria-label="t('system.role.savePermissions')"
                :icon="useRenderIcon(Check)"
                :disabled="!menuReady || menuSaving"
                @click="handleSave"
              />
            </Auth>
          </div>
          <p class="font-bold truncate">
            {{ t("system.role.permissionSettings") }}
            {{ `${curRow?.name ? `（${curRow.name}）` : ""}` }}
          </p>
        </div>
        <el-alert v-if="menuError" :title="menuError" type="error" show-icon>
          <el-button link type="primary" @click="handleMenu(curRow)">{{
            t("system.common.retry")
          }}</el-button>
        </el-alert>
        <el-skeleton v-if="menuLoading" :rows="4" animated />
        <el-tabs v-show="menuReady" v-model="menuTab" v-loading="menuSaving" stretch>
          <el-tab-pane :label="t('system.role.pagePermissions')" name="menu">
            <el-input
              v-model="treeSearchValue"
              :placeholder="t('system.role.searchMenus')"
              class="mb-1"
              clearable
              @input="onQueryChanged"
            />
            <div class="flex flex-wrap">
              <el-checkbox v-model="isExpandAll" :label="t('system.role.expandCollapse')" />
              <el-checkbox v-model="isSelectAll" :label="t('system.role.selectAll')" />
              <el-checkbox v-model="isLinkage" :label="t('system.role.linkParents')" />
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
          <el-tab-pane :label="t('system.role.homePage')" name="home">
            <el-form label-position="top" class="pt-2">
              <el-form-item :label="t('system.role.loginHome')">
                <el-select
                  v-if="homePageOptions.length > 0"
                  v-model="homePageId"
                  class="w-full"
                  clearable
                  filterable
                  :placeholder="t('system.role.selectHome')"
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
                  :description="t('system.role.noPages')"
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
