<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { ref, reactive, watch } from "vue";
import Motion from "../utils/motion";
import { message } from "@/utils/message";
import { registerRules } from "../utils/rule";
import { PasswordSchema } from "@hono-elplus-admin/shared/validation";
import { zodFormRule } from "@/utils/zod-form";
import type { FormInstance } from "element-plus";
import { registerApi } from "@/api/user";
import { $t, transformI18n } from "@/plugins/i18n";
import { useUserStoreHook } from "@/store/modules/user";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import Lock from "~icons/ri/lock-fill";
import Message from "~icons/ri/mail-fill";
import User from "~icons/ri/user-3-fill";

const { t, locale } = useI18n();
const loading = ref(false);
const ruleForm = reactive({
  username: "",
  email: "",
  password: "",
  confirmPassword: ""
});
const ruleFormRef = ref<FormInstance>();
watch(locale, () => ruleFormRef.value?.clearValidate());
const repeatPasswordRule = [
  {
    ...zodFormRule(
      PasswordSchema.refine(value => value === ruleForm.password),
      issue =>
        t(
          issue.code === "custom" && ruleForm.confirmPassword !== ruleForm.password
            ? "validation.passwordMismatch"
            : "validation.password"
        )
    ),
    required: true,
    trigger: "blur"
  }
];

const onUpdate = async (formEl: FormInstance | undefined) => {
  if (!formEl) return;
  await formEl.validate(async valid => {
    if (valid) {
      loading.value = true;
      try {
        await registerApi({
          username: ruleForm.username,
          email: ruleForm.email,
          password: ruleForm.password,
          confirmPassword: ruleForm.confirmPassword
        });
        message(transformI18n($t("login.pureRegisterSuccess")), {
          type: "success"
        });
        useUserStoreHook().SET_CURRENTPAGE(0);
      } catch (err: any) {
        message(
          err?.msg || (err instanceof Error ? err.message : "") || t("login.registerFailed"),
          { type: "error" }
        );
      } finally {
        loading.value = false;
      }
    } else {
      loading.value = false;
    }
  });
};

function onBack() {
  useUserStoreHook().SET_CURRENTPAGE(0);
}
</script>

<template>
  <el-form ref="ruleFormRef" :model="ruleForm" :rules="registerRules" size="large">
    <Motion>
      <el-form-item prop="username">
        <el-input
          v-model="ruleForm.username"
          clearable
          :placeholder="t('login.pureUsername')"
          :prefix-icon="useRenderIcon(User)"
        />
      </el-form-item>
    </Motion>

    <Motion :delay="100">
      <el-form-item prop="email">
        <el-input
          v-model="ruleForm.email"
          clearable
          :placeholder="t('profile.email')"
          :prefix-icon="useRenderIcon(Message)"
        />
      </el-form-item>
    </Motion>

    <Motion :delay="150">
      <el-form-item prop="password">
        <el-input
          v-model="ruleForm.password"
          clearable
          show-password
          :placeholder="t('login.purePassword')"
          :prefix-icon="useRenderIcon(Lock)"
        />
      </el-form-item>
    </Motion>

    <Motion :delay="200">
      <el-form-item :rules="repeatPasswordRule" prop="confirmPassword">
        <el-input
          v-model="ruleForm.confirmPassword"
          clearable
          show-password
          :placeholder="t('login.pureSure')"
          :prefix-icon="useRenderIcon(Lock)"
        />
      </el-form-item>
    </Motion>

    <Motion :delay="250">
      <el-form-item>
        <el-button
          class="w-full"
          size="default"
          type="primary"
          :loading="loading"
          @click="onUpdate(ruleFormRef)"
        >
          {{ t("login.pureDefinite") }}
        </el-button>
      </el-form-item>
    </Motion>

    <Motion :delay="300">
      <el-form-item>
        <el-button class="w-full" size="default" @click="onBack">
          {{ t("login.pureBack") }}
        </el-button>
      </el-form-item>
    </Motion>
  </el-form>
</template>
