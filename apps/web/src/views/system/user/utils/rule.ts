import { reactive } from "vue";
import type { FormRules } from "element-plus";
import { EmailSchema, PasswordSchema, UsernameSchema } from "@hono-elplus-admin/shared/validation";
import { transformI18n } from "@/plugins/i18n";
import { zodFormRule } from "@/utils/zod-form";

/** User fields follow the shared creation policy. */
export const formRules = reactive<FormRules>({
  username: [
    {
      ...zodFormRule(UsernameSchema, () => transformI18n("validation.username")),
      required: true,
      trigger: "blur"
    }
  ],
  password: [
    {
      ...zodFormRule(PasswordSchema, () => transformI18n("validation.password")),
      required: true,
      trigger: "blur"
    }
  ],
  email: [
    {
      ...zodFormRule(EmailSchema, () => transformI18n("validation.email")),
      required: true,
      trigger: "blur"
    }
  ]
});
