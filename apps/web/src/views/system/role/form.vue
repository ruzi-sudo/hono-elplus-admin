<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { ref, watch } from "vue";
import { formRules } from "./utils/rule";
import { FormProps } from "./utils/types";

const props = withDefaults(defineProps<FormProps>(), {
  formInline: () => ({
    name: "",
    code: "",
    remark: ""
  })
});

const ruleFormRef = ref();
const { t, locale } = useI18n();
watch(locale, () => ruleFormRef.value?.clearValidate());
const newFormInline = ref(props.formInline);

function getRef() {
  return ruleFormRef.value;
}

defineExpose({ getRef });
</script>

<template>
  <el-form ref="ruleFormRef" :model="newFormInline" :rules="formRules" label-width="auto">
    <el-form-item :label="t('system.role.name')" prop="name">
      <el-input v-model="newFormInline.name" clearable :placeholder="t('system.role.enterName')" />
    </el-form-item>

    <el-form-item :label="t('system.role.code')" prop="code">
      <el-input v-model="newFormInline.code" clearable :placeholder="t('system.role.enterCode')" />
    </el-form-item>

    <el-form-item :label="t('system.common.remark')">
      <el-input
        v-model="newFormInline.remark"
        :placeholder="t('system.common.enterRemark')"
        type="textarea"
      />
    </el-form-item>
  </el-form>
</template>
