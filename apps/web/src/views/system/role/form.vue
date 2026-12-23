<script setup lang="ts">
import { ref } from "vue";
import { useI18n } from "vue-i18n";
import { formRules } from "./utils/rule";
import { FormProps } from "./utils/types";

const props = withDefaults(defineProps<FormProps>(), {
  formInline: () => ({
    name: "",
    code: "",
    remark: "",
  }),
});

const { t } = useI18n();
const ruleFormRef = ref();
const newFormInline = ref(props.formInline);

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
    <el-form-item :label="t('systemRole.roleName')" prop="name">
      <el-input
        v-model="newFormInline.name"
        clearable
        :placeholder="t('systemRole.roleNamePlaceholder')"
      />
    </el-form-item>

    <el-form-item :label="t('systemRole.roleCode')" prop="code">
      <el-input
        v-model="newFormInline.code"
        clearable
        :placeholder="t('systemRole.roleCodePlaceholder')"
      />
    </el-form-item>

    <el-form-item :label="t('common.remark')">
      <el-input
        v-model="newFormInline.remark"
        :placeholder="t('common.remarkPlaceholder')"
        type="textarea"
      />
    </el-form-item>
  </el-form>
</template>
