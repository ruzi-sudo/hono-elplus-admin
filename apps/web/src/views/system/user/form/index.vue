<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { ref, onMounted, watch } from "vue";
import ReCol from "@/components/ReCol";
import { formRules } from "../utils/rule";
import { FormProps } from "../utils/types";
import { usePublicHooks } from "../../hooks";
import { getAllRoleList } from "@/api/system";
import { hasPerms } from "@/utils/auth";

const props = withDefaults(defineProps<FormProps>(), {
  formInline: () => ({
    title: "add",
    username: "",
    password: "",
    email: "",
    roleIds: [2],
    status: 1,
    remark: ""
  })
});

const ruleFormRef = ref();
const { switchStyle } = usePublicHooks();
const newFormInline = ref(props.formInline);
const { t, locale } = useI18n();
watch(locale, () => ruleFormRef.value?.clearValidate());
const roleOptions = ref<{ id: number; name: string }[]>([]);
const canAssignRoles = hasPerms("system-user:assign-role");

onMounted(async () => {
  if (!canAssignRoles) return;
  const { data } = await getAllRoleList();
  roleOptions.value = Array.isArray(data) ? data : [];
});

function getRef() {
  return ruleFormRef.value;
}

defineExpose({ getRef });
</script>

<template>
  <el-form ref="ruleFormRef" :model="newFormInline" :rules="formRules" label-width="auto">
    <el-row :gutter="30">
      <re-col v-if="canAssignRoles" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.user.username')" prop="username">
          <el-input
            v-model="newFormInline.username"
            clearable
            :placeholder="t('system.user.enterUsername')"
          />
        </el-form-item>
      </re-col>

      <re-col v-if="newFormInline.title === 'add'" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.user.password')" prop="password">
          <el-input
            v-model="newFormInline.password"
            clearable
            :placeholder="t('system.user.enterPassword')"
          />
        </el-form-item>
      </re-col>
      <re-col :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.user.email')" prop="email">
          <el-input
            v-model="newFormInline.email"
            clearable
            :placeholder="t('system.user.enterEmail')"
          />
        </el-form-item>
      </re-col>
      <re-col :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.user.selectRoles')" prop="roleIds">
          <el-select
            v-model="newFormInline.roleIds"
            :placeholder="t('system.user.selectRoles')"
            class="w-full"
            multiple
            collapse-tags
          >
            <el-option
              v-for="role in roleOptions"
              :key="role.id"
              :label="role.name"
              :value="role.id"
            />
          </el-select>
        </el-form-item>
      </re-col>

      <re-col v-if="newFormInline.title === 'add'" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.common.status')">
          <el-switch
            v-model="newFormInline.status"
            inline-prompt
            :active-value="1"
            :inactive-value="0"
            :active-text="t('system.common.enable')"
            :inactive-text="t('system.common.disable')"
            :style="switchStyle"
          />
        </el-form-item>
      </re-col>

      <re-col>
        <el-form-item :label="t('system.common.remark')">
          <el-input
            v-model="newFormInline.remark"
            :placeholder="t('system.common.enterRemark')"
            type="textarea"
          />
        </el-form-item>
      </re-col>
    </el-row>
  </el-form>
</template>
