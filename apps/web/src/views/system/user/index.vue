<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { ref } from "vue";
import { useUser } from "./utils/hook";
import { PureTableBar } from "@/components/RePureTableBar";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import { hasAnyPerms } from "@/utils/auth";

import Password from "~icons/ri/lock-password-line";
import More from "~icons/ep/more-filled";
import Delete from "~icons/ep/delete";
import EditPen from "~icons/ep/edit-pen";
import Refresh from "~icons/ep/refresh";
import AddFill from "~icons/ri/add-circle-line";

const { t } = useI18n();
defineOptions({
  name: "SystemUser"
});

const treeRef = ref();
const formRef = ref();
const tableRef = ref();

const {
  form,
  loading,
  columns,
  dataList,
  selectedNum,
  pagination,
  buttonClass,
  deviceDetection,
  onSearch,
  resetForm,
  onbatchDel,
  openDialog,
  handleDelete,
  handleReset,
  handleSizeChange,
  onSelectionCancel,
  handleCurrentChange,
  handleSortChange,
  handleSelectionChange
} = useUser(tableRef);
</script>

<template>
  <div :class="['flex', 'justify-between', deviceDetection() && 'flex-wrap']">
    <div :class="[deviceDetection() ? ['w-full', 'mt-2'] : 'w-full']">
      <el-form
        ref="formRef"
        :inline="true"
        :model="form"
        class="search-form bg-bg_color w-full pl-8 pt-3 overflow-auto"
      >
        <el-form-item :label="t('system.user.username')" prop="username">
          <el-input
            v-model="form.username"
            :placeholder="t('system.user.enterUsername')"
            clearable
            class="w-45!"
          />
        </el-form-item>
        <el-form-item :label="t('system.user.email')" prop="email">
          <el-input
            v-model="form.email"
            :placeholder="t('system.user.enterEmail')"
            clearable
            class="w-45!"
          />
        </el-form-item>
        <el-form-item :label="t('system.common.status')" prop="status">
          <el-select
            v-model="form.status"
            :placeholder="t('system.common.select')"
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

      <PureTableBar :title="t('system.user.management')" :columns="columns" @refresh="onSearch">
        <template #buttons>
          <Auth value="system-user:add">
            <el-button type="primary" :icon="useRenderIcon(AddFill)" @click="openDialog()">
              {{ t("system.user.add") }}
            </el-button>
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
                {{ t("system.common.selectedCount", { count: selectedNum }) }}
              </span>
              <el-button type="primary" text @click="onSelectionCancel">
                {{ t("system.common.clearSelection") }}
              </el-button>
            </div>
            <Auth value="system-user:batch-delete">
              <el-popconfirm :title="t('system.common.confirmDelete')" @confirm="onbatchDel">
                <template #reference>
                  <el-button type="danger" text class="mr-1!">
                    {{ t("system.common.batchDelete") }}
                  </el-button>
                </template>
              </el-popconfirm>
            </Auth>
          </div>
          <pure-table
            ref="tableRef"
            row-key="id"
            adaptive
            :adaptiveConfig="{ offsetBottom: 108 }"
            align-whole="center"
            table-layout="auto"
            :loading="loading"
            :size="size"
            :data="dataList"
            :columns="dynamicColumns"
            :pagination="{ ...pagination, size }"
            :header-cell-style="{
              background: 'var(--el-fill-color-light)',
              color: 'var(--el-text-color-primary)'
            }"
            @selection-change="handleSelectionChange"
            @page-size-change="handleSizeChange"
            @page-current-change="handleCurrentChange"
            @sort-change="handleSortChange"
          >
            <template #operation="{ row }">
              <Auth value="system-user:edit">
                <el-button
                  class="reset-margin"
                  link
                  type="primary"
                  :size="size"
                  :icon="useRenderIcon(EditPen)"
                  @click="openDialog('edit', row)"
                >
                  {{ t("system.common.edit") }}
                </el-button>
              </Auth>
              <Auth value="system-user:delete">
                <el-popconfirm
                  :title="t('system.user.confirmDelete', { id: row.id })"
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
                      {{ t("system.common.delete") }}
                    </el-button>
                  </template>
                </el-popconfirm>
              </Auth>
              <el-dropdown v-if="hasAnyPerms(['system-user:reset-password'])">
                <el-button
                  class="ml-3! mt-0.5!"
                  link
                  type="primary"
                  :size="size"
                  :icon="useRenderIcon(More)"
                />
                <template #dropdown>
                  <el-dropdown-menu>
                    <Auth value="system-user:reset-password">
                      <el-dropdown-item>
                        <el-button
                          :class="buttonClass"
                          link
                          type="primary"
                          :size="size"
                          :icon="useRenderIcon(Password)"
                          @click="handleReset(row)"
                        >
                          {{ t("system.user.resetPassword") }}
                        </el-button>
                      </el-dropdown-item>
                    </Auth>
                  </el-dropdown-menu>
                </template>
              </el-dropdown>
            </template>
          </pure-table>
        </template>
      </PureTableBar>
    </div>
  </div>
</template>

<style lang="scss" scoped>
:deep(.el-dropdown-menu__item i) {
  margin: 0;
}

:deep(.el-button:focus-visible) {
  outline: none;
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
