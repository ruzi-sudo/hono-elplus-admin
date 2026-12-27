<script setup lang="ts">
import QRCode from "qrcode";
import { useI18n } from "vue-i18n";
import {
  computed,
  reactive,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from "vue";
import type { FormInstance, FormRules } from "element-plus";
import Motion from "../utils/motion";
import { message } from "@/utils/message";
import type { LoginResult, TwoFactorChallengeResult } from "@/api/user";
import { useUserStoreHook } from "@/store/modules/user";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import CopyLine from "~icons/ri/file-copy-line";
import DownloadLine from "~icons/ri/download-2-line";
import KeyLine from "~icons/ri/key-2-line";
import ShieldKeyhole from "~icons/ri/shield-keyhole-line";

defineOptions({
  name: "LoginTwoFactor",
});

const { username, challenge } = defineProps<{
  username: string;
  challenge: TwoFactorChallengeResult;
}>();

const emit = defineEmits<{
  verified: [session: LoginResult];
  back: [];
}>();

const { t } = useI18n();
const formRef = useTemplateRef<FormInstance>("twoFactorFormRef");
const loading = shallowRef(false);
const useRecoveryCode = shallowRef(false);
const remainingSeconds = shallowRef(challenge.expiresIn);
const qrCodeDataUrl = shallowRef("");
const enrolledSession = ref<LoginResult | null>(null);
const enrolledBackupCodes = ref<string[]>([]);

const form = reactive({
  twoFactorCode: "",
});

const isSetupMode = computed(() => challenge.setupRequired === true);
const setupSecret = computed(() =>
  challenge.setupRequired ? challenge.secret : "",
);

watch(
  () => challenge,
  (nextChallenge, _prev, onCleanup) => {
    let active = true;
    remainingSeconds.value = Math.max(0, Math.floor(nextChallenge.expiresIn));
    useRecoveryCode.value = false;
    form.twoFactorCode = "";
    enrolledSession.value = null;
    enrolledBackupCodes.value = [];
    qrCodeDataUrl.value = "";

    if (nextChallenge.setupRequired) {
      void QRCode.toDataURL(nextChallenge.otpauthUrl, {
        width: 184,
        margin: 2,
      })
        .then((url) => {
          if (active) qrCodeDataUrl.value = url;
        })
        .catch(() => {
          if (active) qrCodeDataUrl.value = "";
        });
    }

    const timer = window.setInterval(() => {
      if (remainingSeconds.value > 0) {
        remainingSeconds.value -= 1;
      }
    }, 1000);
    onCleanup(() => {
      active = false;
      window.clearInterval(timer);
    });
  },
  { immediate: true },
);

const isExpired = computed(() => remainingSeconds.value <= 0);

const formattedRemainingTime = computed(() => {
  const mins = Math.floor(remainingSeconds.value / 60);
  const secs = remainingSeconds.value % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
});

const rules = computed<FormRules>(() => ({
  twoFactorCode: [
    {
      required: true,
      message:
        !isSetupMode.value && useRecoveryCode.value
          ? t("login.twoFactorRecoveryRequired")
          : t("login.twoFactorCodeRequired"),
      trigger: "blur",
    },
    {
      validator: (_rule, value: string, callback) => {
        const trimmed = (value || "").trim();
        if (
          (isSetupMode.value || !useRecoveryCode.value) &&
          !/^\d{6}$/.test(trimmed)
        ) {
          callback(new Error(t("login.twoFactorCodeInvalid")));
          return;
        }
        callback();
      },
      trigger: "blur",
    },
  ],
}));

function toggleCodeMode() {
  if (isSetupMode.value) return;
  useRecoveryCode.value = !useRecoveryCode.value;
  form.twoFactorCode = "";
  formRef.value?.clearValidate();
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

function handleEnterAfterBackup() {
  if (!enrolledSession.value) return;
  emit("verified", enrolledSession.value);
}

async function onSubmit() {
  if (!formRef.value || loading.value || isExpired.value) return;
  const valid = await formRef.value.validate().catch(() => false);
  if (!valid) return;

  loading.value = true;
  try {
    const { data } = await useUserStoreHook().verifyTwoFactorLogin({
      challengeToken: challenge.challengeToken,
      twoFactorCode: form.twoFactorCode.trim(),
    });
    if (data.backupCodes && data.backupCodes.length > 0) {
      enrolledSession.value = data;
      enrolledBackupCodes.value = data.backupCodes;
      return;
    }
    emit("verified", data);
  } catch (err: any) {
    message(err?.message || t("login.twoFactorVerifyFailed"), {
      type: "error",
    });
  } finally {
    loading.value = false;
  }
}
</script>

<template>
  <div v-if="enrolledSession && enrolledBackupCodes.length > 0">
    <Motion>
      <div class="two-factor-header mb-4 text-left">
        <p class="two-factor-title text-base font-semibold">
          {{ t("login.twoFactorBackupTitle") }}
        </p>
      </div>
    </Motion>

    <Motion :delay="80">
      <el-alert
        class="mb-4!"
        type="warning"
        show-icon
        :closable="false"
        :title="t('accountSettings.twoFactorBackupOnceAlert')"
      />
    </Motion>

    <Motion :delay="120">
      <div class="two-factor-codes-grid mb-4">
        <code
          v-for="code in enrolledBackupCodes"
          :key="code"
          class="two-factor-code-item"
        >
          {{ code }}
        </code>
      </div>
    </Motion>

    <Motion :delay="160">
      <div class="mb-4 flex flex-wrap gap-2">
        <el-button
          size="small"
          :icon="useRenderIcon(CopyLine)"
          @click="copyText(enrolledBackupCodes.join('\n'))"
        >
          {{ t("accountSettings.twoFactorCopyAllCodes") }}
        </el-button>
        <el-button
          size="small"
          :icon="useRenderIcon(DownloadLine)"
          @click="downloadCodes(enrolledBackupCodes)"
        >
          {{ t("accountSettings.twoFactorDownloadCodes") }}
        </el-button>
      </div>
    </Motion>

    <Motion :delay="200">
      <el-button
        class="w-full"
        size="default"
        type="primary"
        @click="handleEnterAfterBackup"
      >
        {{ t("login.twoFactorEnterSystem") }}
      </el-button>
    </Motion>
  </div>

  <el-form
    v-else
    ref="twoFactorFormRef"
    :model="form"
    :rules="rules"
    size="large"
    @submit.prevent="onSubmit"
  >
    <Motion>
      <div class="two-factor-header mb-3 text-left">
        <p class="two-factor-title text-base font-semibold">
          {{
            isSetupMode
              ? t("login.twoFactorSetupTitle")
              : t("login.twoFactorTitle")
          }}
        </p>
        <p class="two-factor-desc mt-1 text-xs">
          {{
            isSetupMode
              ? t("login.twoFactorSetupDesc", { username })
              : t("login.twoFactorDesc", { username })
          }}
        </p>
      </div>
    </Motion>

    <Motion v-if="isSetupMode" :delay="80">
      <div class="two-factor-qr-box mb-3 flex flex-col items-center">
        <img
          v-if="qrCodeDataUrl"
          :src="qrCodeDataUrl"
          :alt="t('accountSettings.twoFactorQrAlt')"
          class="two-factor-qr-image"
        />
        <div class="two-factor-secret-row mt-2 flex w-full items-center gap-2">
          <code class="two-factor-secret-value flex-1 break-all">
            {{ setupSecret }}
          </code>
          <el-button
            size="small"
            :icon="useRenderIcon(CopyLine)"
            @click="copyText(setupSecret)"
          >
            {{ t("accountSettings.twoFactorCopySecret") }}
          </el-button>
        </div>
      </div>
    </Motion>

    <Motion :delay="100">
      <el-alert
        v-if="isExpired"
        class="mb-4!"
        type="warning"
        show-icon
        :closable="false"
        :title="t('login.twoFactorChallengeExpired')"
      />
    </Motion>

    <Motion :delay="120">
      <el-form-item prop="twoFactorCode">
        <el-input
          v-model="form.twoFactorCode"
          clearable
          :disabled="isExpired"
          :maxlength="!isSetupMode && useRecoveryCode ? 16 : 6"
          :inputmode="!isSetupMode && useRecoveryCode ? 'text' : 'numeric'"
          :autocomplete="
            !isSetupMode && useRecoveryCode ? 'off' : 'one-time-code'
          "
          spellcheck="false"
          autocapitalize="characters"
          autocorrect="off"
          :placeholder="
            !isSetupMode && useRecoveryCode
              ? t('login.twoFactorRecoveryPlaceholder')
              : t('login.twoFactorCodePlaceholder')
          "
          :prefix-icon="
            useRenderIcon(
              !isSetupMode && useRecoveryCode ? KeyLine : ShieldKeyhole,
            )
          "
        />
      </el-form-item>
    </Motion>

    <Motion :delay="160">
      <div class="two-factor-meta mb-4 flex-bc text-xs">
        <span v-if="!isExpired">
          {{ t("login.twoFactorExpiresHint", { time: formattedRemainingTime }) }}
        </span>
        <span v-else />
        <el-button
          v-if="!isSetupMode"
          link
          type="primary"
          @click="toggleCodeMode"
        >
          {{
            useRecoveryCode
              ? t("login.twoFactorUseAuthenticator")
              : t("login.twoFactorUseRecovery")
          }}
        </el-button>
      </div>
    </Motion>

    <Motion :delay="200">
      <el-form-item>
        <el-button
          class="w-full"
          size="default"
          type="primary"
          native-type="submit"
          :loading="loading"
          :disabled="isExpired"
        >
          {{
            isSetupMode
              ? t("login.twoFactorBindAndLogin")
              : t("login.twoFactorVerify")
          }}
        </el-button>
      </el-form-item>
    </Motion>

    <Motion :delay="240">
      <el-form-item>
        <el-button
          class="w-full"
          size="default"
          :disabled="loading"
          @click="emit('back')"
        >
          {{ t("login.twoFactorBackToLogin") }}
        </el-button>
      </el-form-item>
    </Motion>
  </el-form>
</template>

<style scoped>
.two-factor-title {
  color: var(--el-text-color-primary);
}

.two-factor-desc,
.two-factor-meta {
  color: var(--el-text-color-secondary);
}

.two-factor-qr-box {
  padding: 12px;
  background-color: var(--el-fill-color-lighter);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 8px;
}

.two-factor-qr-image {
  width: 184px;
  height: 184px;
  background-color: #fff;
  border-radius: 6px;
}

.two-factor-secret-row {
  text-align: left;
}

.two-factor-secret-value {
  font-family: var(--el-font-family-mono, monospace);
  font-size: 12px;
  color: var(--el-text-color-primary);
  letter-spacing: 0.06em;
}

.two-factor-codes-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.two-factor-code-item {
  padding: 6px 10px;
  font-family: var(--el-font-family-mono, monospace);
  font-size: 13px;
  font-weight: 600;
  color: var(--el-text-color-primary);
  text-align: center;
  letter-spacing: 0.06em;
  background-color: var(--el-fill-color-light);
  border: 1px solid var(--el-border-color-lighter);
  border-radius: 6px;
}
</style>
