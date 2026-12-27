<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { useUser } from "./utils/hook";
import { PureTableBar } from "@/components/RePureTableBar";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import { hasPerms } from "@/utils/auth";

import Password from "~icons/ri/lock-password-line";
import ShieldKeyhole from "~icons/ri/shield-keyhole-line";
import More from "~icons/ep/more-filled";
import Delete from "~icons/ep/delete";
import EditPen from "~icons/ep/edit-pen";
import Refresh from "~icons/ep/refresh";
import AddFill from "~icons/ri/add-circle-line";

defineOptions({
  name: "SystemUser",
});

const { t } = useI18n();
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
  handleResetTwoFactor,
  isProtectedUserRow,
  canDeleteRow,
  canResetRowPassword,
  canResetRowTwoFactor,
  handleSizeChange,
  onSelectionCancel,
  handleCurrentChange,
  handleSortChange,
  handleSelectionChange,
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
        <el-form-item :label="t('systemUser.usernameLabel')" prop="username">
          <el-input
            v-model="form.username"
            :placeholder="t('systemUser.usernamePlaceholder')"
            clearable
            class="w-45!"
          />
        </el-form-item>
        <el-form-item :label="t('systemUser.emailLabel')" prop="email">
          <el-input
            v-model="form.email"
            :placeholder="t('common.emailPlaceholder')"
            clearable
            class="w-45!"
          />
        </el-form-item>
        <el-form-item :label="t('systemUser.statusLabel')" prop="status">
          <el-select
            v-model="form.status"
            :placeholder="t('common.selectPlaceholder')"
            clearable
            class="w-45!"
          >
            <el-option :label="t('systemUser.statusOpen')" value="1" />
            <el-option :label="t('systemUser.statusClosed')" value="0" />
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

      <PureTableBar
        :title="t('systemUser.title')"
        :columns="columns"
        @refresh="onSearch"
      >
        <template #buttons>
          <Auth value="system-user:add">
            <el-button
              type="primary"
              :icon="useRenderIcon(AddFill)"
              @click="openDialog()"
            >
              {{ t("systemUser.addUser") }}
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
                {{ t("common.selectedCount", { count: selectedNum }) }}
              </span>
              <el-button type="primary" text @click="onSelectionCancel">
                {{ t("common.cancelSelection") }}
              </el-button>
            </div>
            <Auth value="system-user:batch-delete">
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
              color: 'var(--el-text-color-primary)',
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
                  :disabled="isProtectedUserRow(row)"
                  :icon="useRenderIcon(EditPen)"
                  @click="openDialog('edit', row)"
                >
                  {{ t("common.edit") }}
                </el-button>
              </Auth>
              <Auth value="system-user:delete">
                <el-popconfirm
                  :title="t('systemUser.confirmDeleteRow', { id: row.id })"
                  @confirm="handleDelete(row)"
                >
                  <template #reference>
                    <el-button
                      class="reset-margin"
                      link
                      type="primary"
                      :size="size"
                      :disabled="!canDeleteRow(row)"
                      :icon="useRenderIcon(Delete)"
                    >
                      {{ t("common.delete") }}
                    </el-button>
                  </template>
                </el-popconfirm>
              </Auth>
              <el-dropdown
                v-if="
                  (hasPerms('system-user:reset-password') &&
                    canResetRowPassword(row)) ||
                  (hasPerms('system-user:reset-2fa') &&
                    canResetRowTwoFactor(row))
                "
              >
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
                      <el-dropdown-item v-if="canResetRowPassword(row)">
                        <el-button
                          :class="buttonClass"
                          link
                          type="primary"
                          :size="size"
                          :icon="useRenderIcon(Password)"
                          @click="handleReset(row)"
                        >
                          {{ t("systemUser.resetPassword") }}
                        </el-button>
                      </el-dropdown-item>
                    </Auth>
                    <Auth value="system-user:reset-2fa">
                      <el-dropdown-item v-if="canResetRowTwoFactor(row)">
                        <el-button
                          :class="buttonClass"
                          link
                          type="warning"
                          :size="size"
                          :icon="useRenderIcon(ShieldKeyhole)"
                          @click="handleResetTwoFactor(row)"
                        >
                          {{ t("systemUser.resetTwoFactor") }}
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
