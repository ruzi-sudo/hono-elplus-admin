import { computed } from "vue";
import type { FormRules } from "element-plus";
import { isEmail } from "@pureadmin/utils";
import { $t, transformI18n } from "@/plugins/i18n";
import { REGEXP_PWD } from "@/views/login/utils/rule";

/** 自定义表单规则校验 */
export const formRules = computed<FormRules>(() => ({
  username: [
    {
      required: true,
      message: transformI18n($t("systemUser.usernameRequired")),
      trigger: "blur",
    },
  ],
  password: [
    {
      required: true,
      message: transformI18n($t("systemUser.passwordRequired")),
      trigger: "blur",
    },
    {
      validator: (_rule, value, callback) => {
        if (!REGEXP_PWD.test(value)) {
          callback(new Error(transformI18n($t("login.purePassWordRuleReg"))));
        } else {
          callback();
        }
      },
      trigger: "blur",
    },
  ],
  email: [
    {
      required: true,
      message: transformI18n($t("systemUser.emailRequired")),
      trigger: "blur",
    },
    {
      validator: (_rule, value, callback) => {
        if (!isEmail(value)) {
          callback(new Error(transformI18n($t("systemUser.emailInvalid"))));
        } else {
          callback();
        }
      },
      trigger: "blur",
    },
  ],
}));
