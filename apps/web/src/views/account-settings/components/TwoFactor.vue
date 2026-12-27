<script setup lang="ts">
import dayjs from "dayjs";
import QRCode from "qrcode";
import { useI18n } from "vue-i18n";
import {
  computed,
  onMounted,
  reactive,
  ref,
  shallowRef,
  useTemplateRef,
} from "vue";
import type { FormInstance, FormRules } from "element-plus";
import { deviceDetection } from "@pureadmin/utils";
import { message } from "@/utils/message";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import {
  type TwoFactorSetupData,
  type TwoFactorStatus,
  disableMineTwoFactor,
  enableMineTwoFactor,
  getMineTwoFactor,
  regenerateMineRecoveryCodes,
  setupMineTwoFactor,
} from "@/api/user";
import CopyLine from "~icons/ri/file-copy-line";
import DownloadLine from "~icons/ri/download-2-line";
import RefreshLine from "~icons/ri/refresh-line";
import ShieldKeyhole from "~icons/ri/shield-keyhole-line";

defineOptions({
  name: "AccountTwoFactor",
});

const { t } = useI18n();

const loading = shallowRef(true);
const status = ref<TwoFactorStatus>({
  enabled: false,
  configured: false,
  confirmedAt: null,
  recoveryCodesRemaining: 0,
});

// Enable 2FA dialog state
const enableDialogVisible = shallowRef(false);
const setupStep = shallowRef<0 | 1 | 2>(0);
const setupSubmitting = shallowRef(false);
const setupInfo = ref<TwoFactorSetupData | null>(null);
const qrCodeDataUrl = shallowRef("");
const generatedBackupCodes = ref<string[]>([]);
const setupPasswordFormRef = useTemplateRef<FormInstance>(
  "setupPasswordFormRef",
);
const setupCodeFormRef = useTemplateRef<FormInstance>("setupCodeFormRef");
const setupPasswordForm = reactive({
  currentPassword: "",
});
const setupCodeForm = reactive({
  totpCode: "",
});

// Disable 2FA dialog state
const disableDialogVisible = shallowRef(false);
const disableSubmitting = shallowRef(false);
const disableFormRef = useTemplateRef<FormInstance>("disableFormRef");
const disableForm = reactive({
  currentPassword: "",
  twoFactorCode: "",
});

// Regenerate recovery codes dialog state
const regenerateDialogVisible = shallowRef(false);
const regenerateSubmitting = shallowRef(false);
const regeneratedBackupCodes = ref<string[]>([]);
const regenerateFormRef = useTemplateRef<FormInstance>("regenerateFormRef");
const regenerateForm = reactive({
  currentPassword: "",
  totpCode: "",
});

const formattedConfirmedAt = computed(() => {
  if (!status.value.confirmedAt) return "-";
  return dayjs(status.value.confirmedAt).format("YYYY-MM-DD HH:mm:ss");
});

const isPendingBind = computed(
  () => status.value.enabled && !status.value.configured,
);

const isRecoveryLow = computed(
  () => status.value.configured && status.value.recoveryCodesRemaining <= 2,
);

const currentPasswordRules = computed<FormRules>(() => ({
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
}));

const totpCodeRules = computed<FormRules>(() => ({
  totpCode: [
    {
      required: true,
      message: t("accountSettings.twoFactorTotpCodeRequired"),
      trigger: "blur",
    },
    {
      pattern: /^\d{6}$/,
      message: t("accountSettings.twoFactorTotpCodeInvalid"),
      trigger: "blur",
    },
  ],
}));

const disableRules = computed<FormRules>(() => ({
  ...currentPasswordRules.value,
  twoFactorCode: [
    {
      required: true,
      message: t("accountSettings.twoFactorCodeOrRecoveryRequired"),
      trigger: "blur",
    },
  ],
}));

const regenerateRules = computed<FormRules>(() => ({
  ...currentPasswordRules.value,
  ...totpCodeRules.value,
}));

async function loadStatus() {
  loading.value = true;
  try {
    const { data } = await getMineTwoFactor();
    if (data) {
      status.value = data;
    }
  } catch (error: any) {
    message(error?.message || t("accountSettings.twoFactorLoadFailed"), {
      type: "error",
    });
  } finally {
    loading.value = false;
  }
}

async function copyText(text: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
    } else {
      const textarea = document.createElement("textarea");
      textarea.value = text;
      textarea.style.position = "fixed";
      textarea.style.opacity = "0";
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand("copy");
      document.body.removeChild(textarea);
    }
    message(t("common.copyDone"), { type: "success" });
  } catch {
    message(t("common.copyFailed"), { type: "error" });
  }
}

function downloadCodes(codes: string[]) {
  const content = `${codes.join("\n")}\n`;
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "2fa-recovery-codes.txt";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function openEnableDialog() {
  setupStep.value = 0;
  setupInfo.value = null;
  qrCodeDataUrl.value = "";
  generatedBackupCodes.value = [];
  setupPasswordForm.currentPassword = "";
  setupCodeForm.totpCode = "";
  enableDialogVisible.value = true;
}

async function handleSetupNext() {
  if (!setupPasswordFormRef.value || setupSubmitting.value) return;
  const valid = await setupPasswordFormRef.value.validate().catch(() => false);
  if (!valid) return;

  setupSubmitting.value = true;
  try {
    const { data } = await setupMineTwoFactor({
      currentPassword: setupPasswordForm.currentPassword,
    });
    setupInfo.value = data;
    qrCodeDataUrl.value = await QRCode.toDataURL(data.otpauthUrl, {
      width: 200,
      margin: 2,
    });
    setupPasswordForm.currentPassword = "";
    setupStep.value = 1;
  } catch (error: any) {
    message(error?.message || t("accountSettings.twoFactorSetupFailed"), {
      type: "error",
    });
  } finally {
    setupSubmitting.value = false;
  }
}

async function handleConfirmEnable() {
  if (!setupCodeFormRef.value || setupSubmitting.value) return;
  const valid = await setupCodeFormRef.value.validate().catch(() => false);
  if (!valid) return;

  setupSubmitting.value = true;
  try {
    const { data } = await enableMineTwoFactor({
      totpCode: setupCodeForm.totpCode.trim(),
    });
    generatedBackupCodes.value = data.backupCodes;
    setupCodeForm.totpCode = "";
    setupStep.value = 2;
    message(t("accountSettings.twoFactorEnableSuccess"), { type: "success" });
    await loadStatus();
  } catch (error: any) {
    message(error?.message || t("accountSettings.twoFactorEnableFailed"), {
      type: "error",
    });
  } finally {
    setupSubmitting.value = false;
  }
}

function closeEnableDialog() {
  enableDialogVisible.value = false;
  setupInfo.value = null;
  qrCodeDataUrl.value = "";
  generatedBackupCodes.value = [];
  setupPasswordForm.currentPassword = "";
  setupCodeForm.totpCode = "";
}

function openDisableDialog() {
  disableForm.currentPassword = "";
  disableForm.twoFactorCode = "";
  disableDialogVisible.value = true;
}

function closeDisableDialog() {
  disableDialogVisible.value = false;
  disableForm.currentPassword = "";
  disableForm.twoFactorCode = "";
}

async function handleDisableSubmit() {
  if (!disableFormRef.value || disableSubmitting.value) return;
  const valid = await disableFormRef.value.validate().catch(() => false);
  if (!valid) return;

  disableSubmitting.value = true;
  try {
    await disableMineTwoFactor({
      currentPassword: disableForm.currentPassword,
      twoFactorCode: disableForm.twoFactorCode.trim(),
    });
    message(t("accountSettings.twoFactorDisableSuccess"), { type: "success" });
    disableDialogVisible.value = false;
    disableForm.currentPassword = "";
    disableForm.twoFactorCode = "";
    await loadStatus();
  } catch (error: any) {
    message(error?.message || t("accountSettings.twoFactorDisableFailed"), {
      type: "error",
    });
  } finally {
    disableSubmitting.value = false;
  }
}

function openRegenerateDialog() {
  regenerateForm.currentPassword = "";
  regenerateForm.totpCode = "";
  regeneratedBackupCodes.value = [];
  regenerateDialogVisible.value = true;
}

async function handleRegenerateSubmit() {
  if (!regenerateFormRef.value || regenerateSubmitting.value) return;
  const valid = await regenerateFormRef.value.validate().catch(() => false);
  if (!valid) return;

  regenerateSubmitting.value = true;
  try {
    const { data } = await regenerateMineRecoveryCodes({
      currentPassword: regenerateForm.currentPassword,
      totpCode: regenerateForm.totpCode.trim(),
    });
    regeneratedBackupCodes.value = data.backupCodes;
    regenerateForm.currentPassword = "";
    regenerateForm.totpCode = "";
    message(t("accountSettings.twoFactorRegenerateSuccess"), {
      type: "success",
    });
    await loadStatus();
  } catch (error: any) {
    message(error?.message || t("accountSettings.twoFactorRegenerateFailed"), {
      type: "error",
    });
  } finally {
    regenerateSubmitting.value = false;
  }
}

function closeRegenerateDialog() {
  regenerateDialogVisible.value = false;
  regeneratedBackupCodes.value = [];
  regenerateForm.currentPassword = "";
  regenerateForm.totpCode = "";
}

onMounted(() => {
  void loadStatus();
});
</script>

<template>
  <div :class="['min-w-45', deviceDetection() ? 'max-w-full' : 'max-w-[70%]']">
    <h3 class="my-8!">{{ t("accountSettings.twoFactor") }}</h3>
    <p class="two-factor-summary mb-6 text-sm/6">
      {{ t("accountSettings.twoFactorDesc") }}
    </p>

    <el-card v-loading="loading" shadow="never" class="two-factor-card">
      <el-alert
        v-if="isPendingBind"
        type="warning"
        show-icon
        :closable="false"
        :title="t('accountSettings.twoFactorPendingBindAlert')"
        class="mb-4!"
      />
      <el-descriptions :column="1" border>
        <el-descriptions-item :label="t('accountSettings.twoFactorStatus')">
          <el-tag
            :type="
              status.configured
                ? 'success'
                : isPendingBind
                  ? 'warning'
                  : 'info'
            "
          >
            {{
              status.configured
                ? t("common.statusEnabled")
                : isPendingBind
                  ? t("accountSettings.twoFactorPendingBind")
                  : t("accountSettings.twoFactorNotEnabled")
            }}
          </el-tag>
        </el-descriptions-item>

        <el-descriptions-item
          v-if="status.configured"
          :label="t('accountSettings.twoFactorConfirmedAt')"
        >
          {{ formattedConfirmedAt }}
        </el-descriptions-item>

        <el-descriptions-item
          v-if="status.configured"
          :label="t('accountSettings.twoFactorRecoveryRemaining')"
        >
          <div class="flex flex-wrap items-center gap-2">
            <el-tag :type="isRecoveryLow ? 'warning' : 'success'">
              {{
                t("accountSettings.twoFactorRecoveryRemainingCount", {
                  count: status.recoveryCodesRemaining,
                })
              }}
            </el-tag>
            <span v-if="isRecoveryLow" class="two-factor-low-tip text-xs">
              {{ t("accountSettings.twoFactorRecoveryLowTip") }}
            </span>
          </div>
        </el-descriptions-item>
      </el-descriptions>

      <div class="mt-6 flex flex-wrap gap-3">
        <el-button
          v-if="!status.configured"
          type="primary"
          :icon="useRenderIcon(ShieldKeyhole)"
          @click="openEnableDialog"
        >
          {{
            isPendingBind
              ? t("accountSettings.twoFactorBindNow")
              : t("accountSettings.twoFactorEnable")
          }}
        </el-button>

        <template v-else>
          <el-button
            type="primary"
            :icon="useRenderIcon(RefreshLine)"
            @click="openRegenerateDialog"
          >
            {{ t("accountSettings.twoFactorRegenerateCodes") }}
          </el-button>
          <el-button type="danger" plain @click="openDisableDialog">
            {{ t("accountSettings.twoFactorDisable") }}
          </el-button>
        </template>
      </div>
    </el-card>

    <!-- Enable 2FA stepped dialog -->
    <el-dialog
      v-model="enableDialogVisible"
      :width="deviceDetection() ? '95%' : '520px'"
      :title="t('accountSettings.twoFactorSetupTitle')"
      destroy-on-close
      :close-on-click-modal="false"
      :fullscreen="deviceDetection()"
      @closed="closeEnableDialog"
    >
      <el-steps :active="setupStep" finish-status="success" simple class="mb-6">
        <el-step :title="t('accountSettings.twoFactorStepPassword')" />
        <el-step :title="t('accountSettings.twoFactorStepScan')" />
        <el-step :title="t('accountSettings.twoFactorStepBackup')" />
      </el-steps>

      <template v-if="setupStep === 0">
        <p class="two-factor-dialog-tip mb-4 text-sm">
          {{ t("accountSettings.twoFactorPasswordTip") }}
        </p>
        <el-form
          ref="setupPasswordFormRef"
          :model="setupPasswordForm"
          :rules="currentPasswordRules"
          label-position="top"
          @submit.prevent="handleSetupNext"
        >
          <el-form-item
            :label="t('accountSettings.currentPassword')"
            prop="currentPassword"
          >
            <el-input
              v-model="setupPasswordForm.currentPassword"
              type="password"
              show-password
              autocomplete="current-password"
              :placeholder="t('accountSettings.currentPasswordPlaceholder')"
            />
          </el-form-item>
        </el-form>
      </template>

      <template v-else-if="setupStep === 1 && setupInfo">
        <p class="two-factor-dialog-tip mb-4 text-sm">
          {{ t("accountSettings.twoFactorScanTip") }}
        </p>
        <div class="two-factor-qr-box mb-4 flex flex-col items-center">
          <img
            v-if="qrCodeDataUrl"
            :src="qrCodeDataUrl"
            :alt="t('accountSettings.twoFactorQrAlt')"
            class="two-factor-qr-image"
          />
        </div>
        <div class="two-factor-secret-box mb-4">
          <div class="two-factor-secret-label mb-1 text-xs">
            {{ t("accountSettings.twoFactorManualSecret") }}
          </div>
          <div class="flex items-center gap-2">
            <code class="two-factor-secret-value flex-1 break-all">
              {{ setupInfo.secret }}
            </code>
            <el-button
              size="small"
              :icon="useRenderIcon(CopyLine)"
              @click="copyText(setupInfo.secret)"
            >
              {{ t("accountSettings.twoFactorCopySecret") }}
            </el-button>
          </div>
        </div>
        <el-form
          ref="setupCodeFormRef"
          :model="setupCodeForm"
          :rules="totpCodeRules"
          label-position="top"
          @submit.prevent="handleConfirmEnable"
        >
          <el-form-item
            :label="t('accountSettings.twoFactorTotpCode')"
            prop="totpCode"
          >
            <el-input
              v-model="setupCodeForm.totpCode"
              maxlength="6"
              inputmode="numeric"
              autocomplete="one-time-code"
              :placeholder="t('accountSettings.twoFactorTotpCodePlaceholder')"
            />
          </el-form-item>
        </el-form>
      </template>

      <template v-else-if="setupStep === 2">
        <el-alert
          type="warning"
          show-icon
          :closable="false"
          :title="t('accountSettings.twoFactorBackupOnceAlert')"
          class="mb-4!"
        />
        <div class="two-factor-codes-grid mb-4">
          <code
            v-for="code in generatedBackupCodes"
            :key="code"
            class="two-factor-code-item"
          >
            {{ code }}
          </code>
        </div>
        <div class="flex flex-wrap gap-2">
          <el-button
            :icon="useRenderIcon(CopyLine)"
            @click="copyText(generatedBackupCodes.join('\n'))"
          >
            {{ t("accountSettings.twoFactorCopyAllCodes") }}
          </el-button>
          <el-button
            :icon="useRenderIcon(DownloadLine)"
            @click="downloadCodes(generatedBackupCodes)"
          >
            {{ t("accountSettings.twoFactorDownloadCodes") }}
          </el-button>
        </div>
      </template>

      <template #footer>
        <template v-if="setupStep === 0">
          <el-button bg text @click="closeEnableDialog">
            {{ t("common.cancel") }}
          </el-button>
          <el-button
            bg
            text
            type="primary"
            :loading="setupSubmitting"
            @click="handleSetupNext"
          >
            {{ t("accountSettings.twoFactorNextStep") }}
          </el-button>
        </template>
        <template v-else-if="setupStep === 1">
          <el-button bg text @click="closeEnableDialog">
            {{ t("common.cancel") }}
          </el-button>
          <el-button
            bg
            text
            type="primary"
            :loading="setupSubmitting"
            @click="handleConfirmEnable"
          >
            {{ t("accountSettings.twoFactorConfirmEnable") }}
          </el-button>
        </template>
        <template v-else>
          <el-button type="primary" @click="closeEnableDialog">
            {{ t("accountSettings.twoFactorDone") }}
          </el-button>
        </template>
      </template>
    </el-dialog>

    <!-- Regenerate recovery codes dialog -->
    <el-dialog
      v-model="regenerateDialogVisible"
      :width="deviceDetection() ? '95%' : '480px'"
      :title="t('accountSettings.twoFactorRegenerateTitle')"
      destroy-on-close
      :close-on-click-modal="false"
      :fullscreen="deviceDetection()"
      @closed="closeRegenerateDialog"
    >
      <template v-if="regeneratedBackupCodes.length === 0">
        <el-alert
          type="warning"
          show-icon
          :closable="false"
          :title="t('accountSettings.twoFactorRegenerateWarning')"
          class="mb-4!"
        />
        <el-form
          ref="regenerateFormRef"
          :model="regenerateForm"
          :rules="regenerateRules"
          label-position="top"
          @submit.prevent="handleRegenerateSubmit"
        >
          <el-form-item
            :label="t('accountSettings.currentPassword')"
            prop="currentPassword"
          >
            <el-input
              v-model="regenerateForm.currentPassword"
              type="password"
              show-password
              autocomplete="current-password"
              :placeholder="t('accountSettings.currentPasswordPlaceholder')"
            />
          </el-form-item>
          <el-form-item
            :label="t('accountSettings.twoFactorTotpCode')"
            prop="totpCode"
          >
            <el-input
              v-model="regenerateForm.totpCode"
              maxlength="6"
              inputmode="numeric"
              autocomplete="one-time-code"
              :placeholder="t('accountSettings.twoFactorTotpCodePlaceholder')"
            />
          </el-form-item>
        </el-form>
      </template>

      <template v-else>
        <el-alert
          type="warning"
          show-icon
          :closable="false"
          :title="t('accountSettings.twoFactorBackupOnceAlert')"
          class="mb-4!"
        />
        <div class="two-factor-codes-grid mb-4">
          <code
            v-for="code in regeneratedBackupCodes"
            :key="code"
            class="two-factor-code-item"
          >
            {{ code }}
          </code>
        </div>
        <div class="flex flex-wrap gap-2">
          <el-button
            :icon="useRenderIcon(CopyLine)"
            @click="copyText(regeneratedBackupCodes.join('\n'))"
          >
            {{ t("accountSettings.twoFactorCopyAllCodes") }}
          </el-button>
          <el-button
            :icon="useRenderIcon(DownloadLine)"
            @click="downloadCodes(regeneratedBackupCodes)"
          >
            {{ t("accountSettings.twoFactorDownloadCodes") }}
          </el-button>
        </div>
      </template>

      <template #footer>
        <template v-if="regeneratedBackupCodes.length === 0">
          <el-button bg text @click="closeRegenerateDialog">
            {{ t("common.cancel") }}
          </el-button>
          <el-button
            bg
            text
            type="primary"
            :loading="regenerateSubmitting"
            @click="handleRegenerateSubmit"
          >
            {{ t("common.confirm") }}
          </el-button>
        </template>
        <template v-else>
          <el-button type="primary" @click="closeRegenerateDialog">
            {{ t("accountSettings.twoFactorDone") }}
          </el-button>
        </template>
      </template>
    </el-dialog>

    <!-- Disable 2FA dialog -->
    <el-dialog
      v-model="disableDialogVisible"
      :width="deviceDetection() ? '95%' : '460px'"
      :title="t('accountSettings.twoFactorDisableTitle')"
      destroy-on-close
      :close-on-click-modal="false"
      :fullscreen="deviceDetection()"
      @closed="closeDisableDialog"
    >
      <el-alert
        type="warning"
        show-icon
        :closable="false"
        :title="t('accountSettings.twoFactorDisableWarning')"
        class="mb-4!"
      />
      <el-form
        ref="disableFormRef"
        :model="disableForm"
        :rules="disableRules"
        label-position="top"
        @submit.prevent="handleDisableSubmit"
      >
        <el-form-item
          :label="t('accountSettings.currentPassword')"
          prop="currentPassword"
        >
          <el-input
            v-model="disableForm.currentPassword"
            type="password"
            show-password
            autocomplete="current-password"
            :placeholder="t('accountSettings.currentPasswordPlaceholder')"
          />
        </el-form-item>
        <el-form-item
          :label="t('accountSettings.twoFactorCodeOrRecovery')"
          prop="twoFactorCode"
        >
          <el-input
            v-model="disableForm.twoFactorCode"
            maxlength="16"
            autocomplete="one-time-code"
            :placeholder="
              t('accountSettings.twoFactorCodeOrRecoveryPlaceholder')
            "
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button bg text @click="closeDisableDialog">
          {{ t("common.cancel") }}
        </el-button>
        <el-button
          bg
          text
          type="danger"
          :loading="disableSubmitting"
          @click="handleDisableSubmit"
        >
          {{ t("common.confirm") }}
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<style scoped>
.two-factor-summary,
.two-factor-dialog-tip,
.two-factor-secret-label {
  color: var(--el-text-color-secondary);
}

.two-factor-low-tip {
  color: var(--el-color-warning);
}

.two-factor-qr-box {
  padding: 16px;
  background-color: var(--el-fill-color-lighter);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
}

.two-factor-qr-image {
  width: 200px;
  height: 200px;
  background-color: #fff;
  border-radius: 6px;
}

.two-factor-secret-box {
  padding: 12px;
  background-color: var(--el-fill-color-lighter);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}

.two-factor-secret-value {
  font-family: var(--el-font-family-mono, monospace);
  font-size: 13px;
  color: var(--el-text-color-primary);
  letter-spacing: 0.08em;
}

.two-factor-codes-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.two-factor-code-item {
  padding: 8px 12px;
  font-family: var(--el-font-family-mono, monospace);
  font-size: 14px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  text-align: center;
  letter-spacing: 0.08em;
  background-color: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}
</style>
