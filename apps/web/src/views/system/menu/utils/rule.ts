import { computed } from "vue";
import type { FormRules } from "element-plus";
import { $t, transformI18n } from "@/plugins/i18n";

/** 自定义表单规则校验 */
export const formRules = computed<FormRules>(() => ({
  title: [
    {
      required: true,
      message: transformI18n($t("systemMenu.menuNameRequired")),
      trigger: "blur",
    },
  ],
  name: [
    {
      required: true,
      message: transformI18n($t("systemMenu.routeNameRequired")),
      trigger: "blur",
    },
  ],
  path: [
    {
      required: true,
      message: transformI18n($t("systemMenu.routePathRequired")),
      trigger: "blur",
    },
  ],
  auths: [
    {
      required: true,
      message: transformI18n($t("systemMenu.authsRequired")),
      trigger: "blur",
    },
  ],
}));
