import { reactive } from "vue";
import type { FormRules } from "element-plus";
import {
  EmailSchema,
  ExistingPasswordSchema,
  PasswordSchema,
  UsernameSchema
} from "@hono-elplus-admin/shared/validation";
import { transformI18n } from "@/plugins/i18n";
import { zodFormRule } from "@/utils/zod-form";

/** Login shares the server's username and password rules. */
export const loginRules = reactive<FormRules>({
  username: [
    {
      ...zodFormRule(UsernameSchema, () => transformI18n("validation.username")),
      required: true,
      trigger: "blur"
    }
  ],
  password: [
    {
      ...zodFormRule(ExistingPasswordSchema, () => transformI18n("validation.currentPassword")),
      required: true,
      trigger: "blur"
    }
  ]
});

/** Registration shares the server's username, email and new-password rules. */
export const registerRules = reactive<FormRules>({
  username: [
    {
      ...zodFormRule(UsernameSchema, () => transformI18n("validation.username")),
      required: true,
      trigger: "blur"
    }
  ],
  email: [
    {
      ...zodFormRule(EmailSchema, () => transformI18n("validation.email")),
      required: true,
      trigger: ["blur", "change"]
    }
  ],
  password: [
    {
      ...zodFormRule(PasswordSchema, () => transformI18n("validation.password")),
      required: true,
      trigger: "blur"
    }
  ]
});
