<script setup lang="ts">
import { computed, ref } from "vue";
import { useI18n } from "vue-i18n";
import { useRole } from "./hook";
import { useUserStoreHook } from "@/store/modules/user";
import { getPickerShortcuts } from "../../utils";
import { PureTableBar } from "@/components/RePureTableBar";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";

import View from "~icons/ep/view";
import Delete from "~icons/ep/delete";
import Refresh from "~icons/ep/refresh";

defineOptions({
  name: "SystemLog",
});

const { t } = useI18n();
const isAdmin = computed(() => useUserStoreHook().roles.includes("admin"));
const formRef = ref();
const tableRef = ref();
const pickerShortcuts = computed(() => getPickerShortcuts());

const {
  form,
  loading,
  columns,
  dataList,
  pagination,
  selectedNum,
  onSearch,
  onDetail,
  clearAll,
  resetForm,
  onbatchDel,
  handleSizeChange,
  onSelectionCancel,
  handleCellDblclick,
  handleCurrentChange,
  handleSortChange,
  handleSelectionChange,
} = useRole(tableRef);
</script>

<template>
  <div class="main">
    <el-form
      ref="formRef"
      :inline="true"
      :model="form"
      class="search-form bg-bg_color w-full pl-8 pt-3 overflow-auto"
    >
      <el-form-item :label="t('monitor.systemLog.module')" prop="module">
        <el-input
          v-model="form.module"
          :placeholder="t('monitor.systemLog.modulePlaceholder')"
          clearable
          class="w-42.5!"
        />
      </el-form-item>
      <el-form-item
        :label="t('monitor.systemLog.requestTime')"
        prop="requestTime"
      >
        <el-date-picker
          v-model="form.requestTime"
          :shortcuts="pickerShortcuts"
          type="datetimerange"
          :range-separator="t('common.rangeSeparator')"
          :start-placeholder="t('common.startDateTime')"
          :end-placeholder="t('common.endDateTime')"
        />
      </el-form-item>
      <el-form-item>
        <el-button
          type="primary"
          :icon="useRenderIcon('ri:search-line')"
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

    <PureTableBar
      :title="t('monitor.systemLog.title')"
      :columns="columns"
      @refresh="onSearch"
    >
      <template #buttons>
        <Auth v-if="isAdmin" value="system-log:clear">
          <el-popconfirm
            :title="t('monitor.loginLog.confirmClearAll')"
            @confirm="clearAll"
          >
            <template #reference>
              <el-button type="danger" :icon="useRenderIcon(Delete)">
                {{ t("monitor.loginLog.clearLogs") }}
              </el-button>
            </template>
          </el-popconfirm>
        </Auth>
      </template>
      <template v-slot="{ size, dynamicColumns }">
        <div
          v-if="selectedNum > 0"
          v-motion-fade
          class="bg-(--el-fill-color-light) w-full h-11.5 mb-2 pl-4 flex items-center"
        >
          <div class="flex-auto">
            <span
              style="font-size: var(--el-font-size-base)"
              class="text-[rgba(42,46,54,0.5)] dark:text-[rgba(220,220,242,0.5)]"
            >
              {{ t("common.selectedCount", { count: selectedNum }) }}
            </span>
            <el-button type="primary" text @click="onSelectionCancel">
              {{ t("common.cancelSelection") }}
            </el-button>
          </div>
          <Auth v-if="isAdmin" value="system-log:batch-delete">
            <el-popconfirm
              :title="t('common.confirmDelete')"
              @confirm="onbatchDel"
            >
              <template #reference>
                <el-button type="danger" text class="mr-1!">
                  {{ t("common.batchDelete") }}
                </el-button>
              </template>
            </el-popconfirm>
          </Auth>
        </div>
        <pure-table
          ref="tableRef"
          row-key="id"
          align-whole="center"
          table-layout="auto"
          :loading="loading"
          :size="size"
          adaptive
          :adaptiveConfig="{ offsetBottom: 108 }"
          :data="dataList"
          :columns="dynamicColumns"
          :pagination="{ ...pagination, size }"
          :header-cell-style="{
            background: 'var(--el-fill-color-light)',
            color: 'var(--el-text-color-primary)',
          }"
          @selection-change="handleSelectionChange"
          @page-size-change="handleSizeChange"
          @page-current-change="handleCurrentChange"
          @sort-change="handleSortChange"
          @cell-dblclick="handleCellDblclick"
        >
          <template #operation="{ row }">
            <Auth value="system-log:view">
              <el-button
                class="reset-margin outline-hidden!"
                link
                type="primary"
                :size="size"
                :icon="useRenderIcon(View)"
                @click="onDetail(row)"
              >
                {{ t("common.details") }}
              </el-button>
            </Auth>
          </template>
        </pure-table>
      </template>
    </PureTableBar>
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
