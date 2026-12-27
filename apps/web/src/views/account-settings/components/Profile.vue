<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { message } from "@/utils/message";
import { computed, onMounted, reactive, ref } from "vue";
import {
  type UserInfo,
  getMine,
  resetMinePassword,
  updateMine,
} from "@/api/user";
import type { FormInstance, FormRules } from "element-plus";
import { deviceDetection, storageLocal } from "@pureadmin/utils";
import { useUserStoreHook } from "@/store/modules/user";
import { userKey, type DataInfo } from "@/utils/auth";
import { getAsyncRoutesCacheKey } from "@/router/async-route-cache";
import { REGEXP_PWD } from "@/views/login/utils/rule";

defineOptions({
  name: "Profile",
});

const { t } = useI18n();
const passwordDialogVisible = ref(false);
const userInfoFormRef = ref<FormInstance>();
const passwordFormRef = ref<FormInstance>();

const userInfos = reactive({
  id: null as number | null,
  username: "",
  email: "",
  roleId: null as number | null,
  roleCode: "",
  roleName: "",
  status: 1,
  twoFactorEnabled: 0,
  twoFactorConfirmedAt: null as string | null,
  remark: "",
  description: "",
});

const passwordForm = reactive({
  currentPassword: "",
  password: "",
  confirmPassword: "",
});

const rules = computed<FormRules<UserInfo & { id: number | null }>>(() => ({
  username: [
    {
      required: true,
      message: t("accountSettings.usernameRequired"),
      trigger: "blur",
    },
  ],
  email: [
    {
      required: true,
      message: t("accountSettings.emailRequired"),
      trigger: "blur",
    },
    {
      type: "email",
      message: t("accountSettings.emailInvalid"),
      trigger: ["blur", "change"],
    },
  ],
}));

const passwordRules = computed<FormRules>(() => ({
  currentPassword: [
    {
      required: true,
      message: t("accountSettings.currentPasswordRequired"),
      trigger: "blur",
    },
    {
      min: 6,
      message: t("accountSettings.passwordMinLength"),
      trigger: "blur",
    },
  ],
  password: [
    {
      required: true,
      message: t("accountSettings.newPasswordRequired"),
      trigger: "blur",
    },
    {
      validator: (_rule, value, callback) => {
        if (!REGEXP_PWD.test(value)) {
          callback(new Error(t("login.purePassWordRuleReg")));
          return;
        }
        callback();
      },
      trigger: "blur",
    },
  ],
  confirmPassword: [
    {
      required: true,
      message: t("accountSettings.confirmPasswordRequired"),
      trigger: "blur",
    },
    {
      validator: (_rule, value, callback) => {
        if (value !== passwordForm.password) {
          callback(new Error(t("accountSettings.passwordMismatch")));
          return;
        }
        callback();
      },
      trigger: ["blur", "change"],
    },
  ],
}));

// 更新信息
const onSubmit = async (formEl: FormInstance) => {
  if (!userInfos.id) return;
  await formEl.validate(async (valid) => {
    if (!valid) return;
    try {
      await updateMine({
        username: userInfos.username,
        email: userInfos.email,
        remark: userInfos.description,
      });
      const storedUser = storageLocal().getItem<DataInfo<number>>(userKey);
      if (storedUser?.username && storedUser.username !== userInfos.username) {
        storageLocal().removeItem(getAsyncRoutesCacheKey(storedUser.username));
      }
      useUserStoreHook().SET_USERNAME(userInfos.username);
      if (storedUser) {
        storageLocal().setItem(userKey, {
          ...storedUser,
          username: userInfos.username,
        });
      }
      message(t("accountSettings.updateSuccess"), { type: "success" });
    } catch (error: any) {
      message(error?.message || t("accountSettings.updateFailed"), {
        type: "error",
      });
    }
  });
};

const openPasswordDialog = () => {
  passwordForm.currentPassword = "";
  passwordForm.password = "";
  passwordForm.confirmPassword = "";
  passwordDialogVisible.value = true;
};

const handleResetPassword = async () => {
  if (!userInfos.id || !passwordFormRef.value) return;
  await passwordFormRef.value.validate(async (valid) => {
    if (!valid) return;
    try {
      await resetMinePassword({
        currentPassword: passwordForm.currentPassword,
        password: passwordForm.password,
      });
      message(t("accountSettings.passwordUpdated"), { type: "success" });
      passwordDialogVisible.value = false;
      useUserStoreHook().clearLoginState();
    } catch (error: any) {
      message(error?.message || t("accountSettings.passwordResetFailed"), {
        type: "error",
      });
    }
  });
};

onMounted(async () => {
  try {
    const { data } = await getMine();
    if (data) {
      Object.assign(userInfos, data);
      userInfos.description = data.description || data.remark || "";
    }
  } catch (error: any) {
    message(error?.message || t("accountSettings.loadFailed"), {
      type: "error",
    });
  }
});
</script>

<template>
  <div :class="['min-w-45', deviceDetection() ? 'max-w-full' : 'max-w-[70%]']">
    <h3 class="my-8!">{{ t("accountSettings.profile") }}</h3>
    <el-form
      ref="userInfoFormRef"
      label-position="top"
      :rules="rules"
      :model="userInfos"
    >
      <el-form-item :label="t('accountSettings.avatar')">
        <el-avatar :size="80">
          {{ Array.from(userInfos.username.trim() || "?")[0].toUpperCase() }}
        </el-avatar>
      </el-form-item>
      <el-form-item :label="t('accountSettings.username')" prop="username">
        <el-input
          v-model="userInfos.username"
          :placeholder="t('accountSettings.usernamePlaceholder')"
        />
      </el-form-item>
      <el-form-item :label="t('accountSettings.email')" prop="email">
        <el-input
          v-model="userInfos.email"
          :placeholder="t('accountSettings.emailPlaceholder')"
          clearable
        />
      </el-form-item>
      <el-form-item :label="t('accountSettings.role')">
        <el-tag v-if="userInfos.roleName || userInfos.roleCode">
          {{ userInfos.roleName || userInfos.roleCode }}
        </el-tag>
        <el-tag v-else type="info">
          {{ t("systemUser.unassigned") }}
        </el-tag>
      </el-form-item>
      <el-form-item :label="t('accountSettings.status')">
        <el-switch
          v-model="userInfos.status"
          disabled
          inline-prompt
          :active-value="1"
          :inactive-value="0"
          :active-text="t('common.enabled')"
          :inactive-text="t('common.disabled')"
        />
      </el-form-item>
      <el-form-item :label="t('accountSettings.twoFactorStatus')">
        <el-tag
          :type="
            userInfos.twoFactorEnabled === 1
              ? userInfos.twoFactorConfirmedAt
                ? 'success'
                : 'warning'
              : 'info'
          "
        >
          {{
            userInfos.twoFactorEnabled === 1
              ? userInfos.twoFactorConfirmedAt
                ? t("common.statusEnabled")
                : t("accountSettings.twoFactorPendingBind")
              : t("accountSettings.twoFactorNotEnabled")
          }}
        </el-tag>
      </el-form-item>
      <el-form-item :label="t('accountSettings.bio')">
        <el-input
          v-model="userInfos.description"
          :placeholder="t('accountSettings.bioPlaceholder')"
          type="textarea"
          :autosize="{ minRows: 6, maxRows: 8 }"
          maxlength="56"
          show-word-limit
        />
      </el-form-item>
      <el-button type="primary" @click="onSubmit(userInfoFormRef)">
        {{ t("accountSettings.updateInfo") }}
      </el-button>
      <el-button @click="openPasswordDialog">
        {{ t("accountSettings.resetPassword") }}
      </el-button>
    </el-form>
    <el-dialog
      v-model="passwordDialogVisible"
      width="30%"
      :title="t('accountSettings.resetPassword')"
      destroy-on-close
      :closeOnClickModal="false"
      :fullscreen="deviceDetection()"
    >
      <el-form
        ref="passwordFormRef"
        :model="passwordForm"
        :rules="passwordRules"
        label-position="top"
      >
        <el-form-item
          :label="t('accountSettings.currentPassword')"
          prop="currentPassword"
        >
          <el-input
            v-model="passwordForm.currentPassword"
            type="password"
            show-password
            autocomplete="current-password"
            :placeholder="t('accountSettings.currentPasswordPlaceholder')"
          />
        </el-form-item>
        <el-form-item :label="t('accountSettings.newPassword')" prop="password">
          <el-input
            v-model="passwordForm.password"
            type="password"
            show-password
            autocomplete="new-password"
            :placeholder="t('accountSettings.newPasswordPlaceholder')"
          />
        </el-form-item>
        <el-form-item
          :label="t('accountSettings.confirmPassword')"
          prop="confirmPassword"
        >
          <el-input
            v-model="passwordForm.confirmPassword"
            type="password"
            show-password
            autocomplete="new-password"
            :placeholder="t('accountSettings.confirmPasswordPlaceholder')"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button bg text @click="passwordDialogVisible = false">
          {{ t("common.cancel") }}
        </el-button>
        <el-button bg text type="primary" @click="handleResetPassword">
          {{ t("common.confirm") }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>
