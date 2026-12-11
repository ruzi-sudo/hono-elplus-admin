import { reactive } from "vue";
import type { FormRules } from "element-plus";
import { MenuFieldsSchema } from "@hono-elplus-admin/shared/validation";
import { transformI18n } from "@/plugins/i18n";
import { zodFormRule } from "@/utils/zod-form";

/** Conditional fields remain required only while their existing form items are mounted. */
export const formRules = reactive<FormRules>({
  title: [
    {
      ...zodFormRule(MenuFieldsSchema.shape.title, () => transformI18n("validation.required")),
      required: true,
      trigger: "blur"
    }
  ],
  name: [
    {
      ...zodFormRule(MenuFieldsSchema.shape.name.unwrap().min(1), () =>
        transformI18n("validation.required")
      ),
      required: true,
      trigger: "blur"
    }
  ],
  path: [
    {
      ...zodFormRule(MenuFieldsSchema.shape.path.unwrap().min(1), () =>
        transformI18n("validation.required")
      ),
      required: true,
      trigger: "blur"
    }
  ],
  auths: [
    {
      ...zodFormRule(MenuFieldsSchema.shape.auths.unwrap().min(1), () =>
        transformI18n("validation.required")
      ),
      required: true,
      trigger: "blur"
    }
  ]
});
