import { computed } from "vue";
import type { FormRules } from "element-plus";
import { $t, transformI18n } from "@/plugins/i18n";

/** 自定义表单规则校验 */
export const formRules = computed<FormRules>(() => ({
  name: [
    {
      required: true,
      message: transformI18n($t("systemRole.roleNameRequired")),
      trigger: "blur",
    },
  ],
  code: [
    {
      required: true,
      message: transformI18n($t("systemRole.roleCodeRequired")),
      trigger: "blur",
    },
  ],
}));
