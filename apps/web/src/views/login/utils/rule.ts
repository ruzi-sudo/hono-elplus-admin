import { computed, reactive } from "vue";
import type { FormRules } from "element-plus";
import { $t, transformI18n } from "@/plugins/i18n";

/** 密码正则（密码格式应为8-18位数字、字母、符号的任意两种组合） */
export const REGEXP_PWD =
  /^(?![0-9]+$)(?![a-z]+$)(?![A-Z]+$)(?!([^(0-9a-zA-Z)]|[()])+$)(?!^.*[\u4E00-\u9FA5].*$)([^(0-9a-zA-Z)]|[()]|[a-z]|[A-Z]|[0-9]){8,18}$/;

const passwordRule = {
  validator: (rule, value, callback) => {
    if (value === "") {
      callback(new Error(transformI18n($t("login.purePassWordReg"))));
    } else if (!REGEXP_PWD.test(value)) {
      callback(new Error(transformI18n($t("login.purePassWordRuleReg"))));
    } else {
      callback();
    }
  },
  trigger: "blur",
};

/** 登录校验 */
const loginRules = reactive<FormRules>({
  password: [passwordRule],
});

/** 注册校验 */
const registerRules = computed<FormRules>(() => ({
  email: [
    {
      required: true,
      message: transformI18n($t("login.pureEmailReg")),
      trigger: "blur",
    },
    {
      type: "email",
      message: transformI18n($t("login.pureEmailCorrectReg")),
      trigger: ["blur", "change"],
    },
  ],
  password: [passwordRule],
}));

export { loginRules, registerRules };
