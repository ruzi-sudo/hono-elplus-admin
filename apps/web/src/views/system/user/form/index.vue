<script setup lang="ts">
import { computed, ref, onMounted } from "vue";
import { useI18n } from "vue-i18n";
import ReCol from "@/components/ReCol";
import { formRules } from "../utils/rule";
import { FormProps } from "../utils/types";
import { usePublicHooks } from "../../hooks";
import { getAllRoleList } from "@/api/system";
import { hasPerms } from "@/utils/auth";
import { useUserStoreHook } from "@/store/modules/user";

const props = withDefaults(defineProps<FormProps>(), {
  formInline: () => ({
    title: "add",
    username: "",
    password: "",
    email: "",
    roleId: 2,
    roleName: "",
    status: 1,
    singleSession: 0,
    remark: "",
  }),
});

const { t } = useI18n();
const userStore = useUserStoreHook();
const ruleFormRef = ref();
const { switchStyle } = usePublicHooks();
const newFormInline = ref(props.formInline);
const roleOptions = ref<{ id: number; name: string }[]>([]);
const initialUsername = newFormInline.value.username ?? "";
const initialRoleId = newFormInline.value.roleId ?? null;
const initialRoleName = newFormInline.value.roleName ?? "";
const displayRoleOptions = computed(() => {
  const options: Array<{ id: number; name: string; disabled?: boolean }> =
    roleOptions.value.map((role) => ({ ...role }));
  if (
    initialRoleId !== null &&
    !options.some((role) => role.id === initialRoleId)
  ) {
    options.unshift({
      id: initialRoleId,
      name: initialRoleName || `#${initialRoleId}`,
      disabled: true,
    });
  }
  return options;
});
const canAssignRoles = computed(() => hasPerms("system-user:assign-role"));
const isEditingSelfAsNonAdmin = computed(
  () =>
    newFormInline.value.title === "edit" &&
    userStore.role !== "admin" &&
    Boolean(userStore.username) &&
    initialUsername === userStore.username,
);

onMounted(async () => {
  if (!canAssignRoles.value) return;
  try {
    const { data } = await getAllRoleList();
    roleOptions.value = Array.isArray(data) ? data : [];
  } catch {
    roleOptions.value = [];
  }
});

function getRef() {
  return ruleFormRef.value;
}

defineExpose({ getRef });
</script>

<template>
  <el-form
    ref="ruleFormRef"
    :model="newFormInline"
    :rules="formRules"
    label-width="96px"
  >
    <el-row :gutter="30">
      <re-col :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('systemUser.username')" prop="username">
          <el-input
            v-model="newFormInline.username"
            clearable
            :placeholder="t('systemUser.usernamePlaceholder')"
          />
        </el-form-item>
      </re-col>

      <re-col
        v-if="newFormInline.title === 'add'"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemUser.password')" prop="password">
          <el-input
            v-model="newFormInline.password"
            type="password"
            show-password
            clearable
            :placeholder="t('systemUser.passwordPlaceholder')"
          />
        </el-form-item>
      </re-col>
      <re-col :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('common.email')" prop="email">
          <el-input
            v-model="newFormInline.email"
            clearable
            :placeholder="t('common.emailPlaceholder')"
          />
        </el-form-item>
      </re-col>
      <re-col v-if="canAssignRoles" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('systemUser.selectRoles')" prop="roleId">
          <el-select
            v-model="newFormInline.roleId"
            :placeholder="t('systemUser.selectRolesPlaceholder')"
            :disabled="isEditingSelfAsNonAdmin"
            :value-on-clear="null"
            clearable
            class="w-full"
          >
            <el-option
              v-for="role in displayRoleOptions"
              :key="role.id"
              :label="role.name"
              :value="role.id"
              :disabled="role.disabled"
            />
          </el-select>
        </el-form-item>
      </re-col>

      <re-col
        v-if="newFormInline.title === 'add'"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemUser.userStatus')">
          <el-switch
            v-model="newFormInline.status"
            inline-prompt
            :active-value="1"
            :inactive-value="0"
            :active-text="t('common.enabled')"
            :inactive-text="t('common.disabled')"
            :style="switchStyle"
          />
        </el-form-item>
      </re-col>

      <re-col :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('systemUser.singleSession')">
          <el-switch
            v-model="newFormInline.singleSession"
            inline-prompt
            :disabled="isEditingSelfAsNonAdmin"
            :active-value="1"
            :inactive-value="0"
            :active-text="t('systemUser.singleSessionEnabled')"
            :inactive-text="t('systemUser.singleSessionDisabled')"
            :style="switchStyle"
          />
        </el-form-item>
      </re-col>

      <re-col>
        <el-form-item :label="t('common.remark')">
          <el-input
            v-model="newFormInline.remark"
            :placeholder="t('common.remarkPlaceholder')"
            type="textarea"
          />
        </el-form-item>
      </re-col>
    </el-row>
  </el-form>
</template>
