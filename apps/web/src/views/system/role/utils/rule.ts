import { reactive } from "vue";
import type { FormRules } from "element-plus";
import { RoleFieldsSchema } from "@hono-elplus-admin/shared/validation";
import { transformI18n } from "@/plugins/i18n";
import { zodFormRule } from "@/utils/zod-form";

/** Role names and codes share the server's length limits. */
export const formRules = reactive<FormRules>({
  name: [
    {
      ...zodFormRule(RoleFieldsSchema.shape.name, () => transformI18n("validation.roleField")),
      required: true,
      trigger: "blur"
    }
  ],
  code: [
    {
      ...zodFormRule(RoleFieldsSchema.shape.code, () => transformI18n("validation.roleField")),
      required: true,
      trigger: "blur"
    }
  ]
});
