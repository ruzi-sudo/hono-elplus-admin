<script setup lang="ts">
import { message } from "@/utils/message";
import { onMounted, reactive, ref, shallowRef, watch } from "vue";
import { type UserInfo, getMine, resetMinePassword, updateMine } from "@/api/user";
import type { FormInstance, FormRules } from "element-plus";
import { deviceDetection } from "@pureadmin/utils";
import { useUserStoreHook } from "@/store/modules/user";
import {
  EmailSchema,
  ExistingPasswordSchema,
  PasswordSchema,
  UsernameSchema
} from "@hono-elplus-admin/shared/validation";
import { useI18n } from "vue-i18n";
import { zodFormRule } from "@/utils/zod-form";

defineOptions({
  name: "Profile"
});

const passwordDialogVisible = ref(false);
const { t, locale } = useI18n();
const userInfoFormRef = ref<FormInstance>();
const passwordFormRef = ref<FormInstance>();
const loading = shallowRef(false);
const loadFailed = shallowRef(false);
const saving = shallowRef(false);
const resettingPassword = shallowRef(false);

const userInfos = reactive({
  id: null as number | null,
  username: "",
  email: "",
  roleIds: [] as number[],
  roles: [] as string[],
  roleNames: [] as string[],
  status: 1,
  remark: "",
  description: ""
});

const passwordForm = reactive({
  currentPassword: "",
  password: "",
  confirmPassword: ""
});

const rules = reactive<FormRules<UserInfo & { id: number | null }>>({
  username: [
    {
      ...zodFormRule(UsernameSchema, () => t("validation.username")),
      required: true,
      trigger: "blur"
    }
  ],
  email: [
    {
      ...zodFormRule(EmailSchema, () => t("validation.email")),
      required: true,
      trigger: ["blur", "change"]
    }
  ]
});

const passwordRules = reactive<FormRules>({
  currentPassword: [
    {
      ...zodFormRule(ExistingPasswordSchema, () => t("validation.password")),
      required: true,
      trigger: "blur"
    }
  ],
  password: [
    {
      ...zodFormRule(PasswordSchema, () => t("validation.password")),
      required: true,
      trigger: "blur"
    }
  ],
  confirmPassword: [
    {
      ...zodFormRule(
        PasswordSchema.refine(value => value === passwordForm.password),
        issue =>
          t(
            issue.code === "custom" && passwordForm.confirmPassword !== passwordForm.password
              ? "validation.passwordMismatch"
              : "validation.password"
          )
      ),
      required: true,
      trigger: ["blur", "change"]
    }
  ]
});

// 更新信息
const onSubmit = async (formEl?: FormInstance) => {
  if (!userInfos.id || !formEl || saving.value) return;
  saving.value = true;
  try {
    if (await formEl.validate().catch(() => false)) {
      const { code, msg } = await updateMine({
        username: userInfos.username,
        email: userInfos.email,
        remark: userInfos.description
      });
      if (code !== 0) {
        message(msg || t("profile.updateFailed"), { type: "error" });
        return;
      }
      message(t("profile.updateSuccess"), { type: "success" });
    }
  } catch (error) {
    message(
      error?.msg || (error instanceof Error ? error.message : "") || t("profile.updateFailed"),
      { type: "error" }
    );
  } finally {
    saving.value = false;
  }
};

const openPasswordDialog = () => {
  passwordForm.currentPassword = "";
  passwordForm.password = "";
  passwordForm.confirmPassword = "";
  passwordDialogVisible.value = true;
};

const handleResetPassword = async () => {
  if (!userInfos.id || !passwordFormRef.value || resettingPassword.value) return;
  resettingPassword.value = true;
  try {
    if (!(await passwordFormRef.value.validate().catch(() => false))) return;
    const { code, msg } = await resetMinePassword({
      currentPassword: passwordForm.currentPassword,
      password: passwordForm.password
    });
    if (code !== 0) {
      message(msg || t("profile.passwordFailed"), { type: "error" });
      return;
    }
    message(t("profile.passwordSuccess"), { type: "success" });
    passwordDialogVisible.value = false;
    useUserStoreHook().clearLoginState();
  } catch (error) {
    message(
      error?.msg || (error instanceof Error ? error.message : "") || t("profile.passwordFailed"),
      { type: "error" }
    );
  } finally {
    resettingPassword.value = false;
  }
};

const loadProfile = async () => {
  if (loading.value) return;
  loading.value = true;
  loadFailed.value = false;
  try {
    const { code, data, msg } = await getMine();
    if (code !== 0) throw new Error(msg || t("profile.loadFailed"));
    Object.assign(userInfos, data);
    userInfos.description = data.description || data.remark || "";
  } catch (error) {
    loadFailed.value = true;
    message(
      error?.msg || (error instanceof Error ? error.message : "") || t("profile.loadFailed"),
      { type: "error" }
    );
  } finally {
    loading.value = false;
  }
};
onMounted(loadProfile);
watch(locale, () => {
  userInfoFormRef.value?.clearValidate();
  passwordFormRef.value?.clearValidate();
});
</script>

<template>
  <div :class="['min-w-45', deviceDetection() ? 'max-w-full' : 'max-w-[70%]']">
    <h3 class="my-8!">{{ t("profile.title") }}</h3>
    <el-alert
      v-if="loadFailed"
      :title="t('profile.loadFailed')"
      type="error"
      :closable="false"
      show-icon
    >
      <el-button :loading="loading" @click="loadProfile">{{ t("routeFeedback.retry") }}</el-button>
    </el-alert>
    <el-form
      ref="userInfoFormRef"
      v-loading="loading"
      :disabled="loading || loadFailed || saving"
      label-position="top"
      :rules="rules"
      :model="userInfos"
    >
      <el-form-item :label="t('profile.avatar')">
        <el-avatar :size="80">
          {{ Array.from(userInfos.username.trim() || "?")[0].toUpperCase() }}
        </el-avatar>
      </el-form-item>
      <el-form-item :label="t('profile.username')" prop="username">
        <el-input v-model="userInfos.username" :placeholder="t('profile.usernamePlaceholder')" />
      </el-form-item>
      <el-form-item :label="t('profile.email')" prop="email">
        <el-input
          v-model="userInfos.email"
          :placeholder="t('profile.emailPlaceholder')"
          clearable
        />
      </el-form-item>
      <el-form-item :label="t('profile.roles')">
        <el-tag v-for="role in userInfos.roleNames" :key="role" class="mr-2!">
          {{ role }}
        </el-tag>
      </el-form-item>
      <el-form-item :label="t('profile.status')">
        <el-switch
          v-model="userInfos.status"
          disabled
          inline-prompt
          :active-value="1"
          :inactive-value="0"
          :active-text="t('profile.enabled')"
          :inactive-text="t('profile.disabled')"
        />
      </el-form-item>
      <el-form-item :label="t('profile.description')">
        <el-input
          v-model="userInfos.description"
          :placeholder="t('profile.descriptionPlaceholder')"
          type="textarea"
          :autosize="{ minRows: 6, maxRows: 8 }"
          maxlength="56"
          show-word-limit
        />
      </el-form-item>
      <el-button type="primary" :loading="saving" @click="onSubmit(userInfoFormRef)">{{
        t("profile.update")
      }}</el-button>
      <el-button @click="openPasswordDialog">{{ t("profile.resetPassword") }}</el-button>
    </el-form>
    <el-dialog
      v-model="passwordDialogVisible"
      width="30%"
      :title="t('profile.resetPassword')"
      destroy-on-close
      :closeOnClickModal="false"
      :close-on-press-escape="!resettingPassword"
      :show-close="!resettingPassword"
      :before-close="
        done => {
          if (!resettingPassword) done();
        }
      "
      :fullscreen="deviceDetection()"
    >
      <el-form
        ref="passwordFormRef"
        :model="passwordForm"
        :rules="passwordRules"
        :disabled="resettingPassword"
        label-position="top"
      >
        <el-form-item :label="t('profile.currentPassword')" prop="currentPassword">
          <el-input
            v-model="passwordForm.currentPassword"
            type="password"
            show-password
            :placeholder="t('profile.currentPasswordPlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('profile.newPassword')" prop="password">
          <el-input
            v-model="passwordForm.password"
            type="password"
            show-password
            :placeholder="t('profile.newPasswordPlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('profile.confirmPassword')" prop="confirmPassword">
          <el-input
            v-model="passwordForm.confirmPassword"
            type="password"
            show-password
            :placeholder="t('profile.confirmPasswordPlaceholder')"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button bg text :disabled="resettingPassword" @click="passwordDialogVisible = false">{{
          t("profile.cancel")
        }}</el-button>
        <el-button
          bg
          text
          type="primary"
          :loading="resettingPassword"
          @click="handleResetPassword"
          >{{ t("buttons.pureConfirm") }}</el-button
        >
      </template>
    </el-dialog>
  </div>
</template>
