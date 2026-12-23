<script setup lang="ts">
import { computed, nextTick, reactive, shallowRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import type { FormInstance, FormRules } from "element-plus";
import {
  createApiPermission,
  updateApiPermission,
  type ApiPermission,
} from "@/api/system";
import { message } from "@/utils/message";

const props = defineProps<{
  permission: ApiPermission | null;
}>();

const visible = defineModel<boolean>({ required: true });
const emit = defineEmits<{
  saved: [];
}>();

const STANDARD_METHODS = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
  "HEAD",
  "OPTIONS",
] as const;

type CatalogDraft = {
  id: number;
  name: string;
  code: string;
  module: string;
  method: string;
  path: string;
  description: string;
  sort: number;
  status: number;
};

const { t } = useI18n();
const formRef = shallowRef<FormInstance>();
const pending = shallowRef(false);
const formError = shallowRef("");
const form = reactive<CatalogDraft>(createEmptyDraft());

const title = computed(() =>
  form.id
    ? t("systemApiPermission.dialogEditTitle")
    : t("systemApiPermission.dialogAddTitle"),
);
const methodOptions = computed(() => {
  const current = props.permission?.method?.trim().toUpperCase();
  if (
    current &&
    !STANDARD_METHODS.includes(current as (typeof STANDARD_METHODS)[number])
  ) {
    return [...STANDARD_METHODS, current];
  }
  return STANDARD_METHODS;
});

const rules = computed<FormRules<CatalogDraft>>(() => ({
  name: [
    {
      required: true,
      message: t("systemApiPermission.fieldNameRequired"),
      trigger: "blur",
    },
  ],
  code: [
    {
      required: true,
      message: t("systemApiPermission.fieldCodeRequired"),
      trigger: "blur",
    },
  ],
  module: [
    {
      required: true,
      message: t("systemApiPermission.fieldModuleRequired"),
      trigger: "blur",
    },
  ],
  method: [
    {
      required: true,
      message: t("systemApiPermission.fieldMethodRequired"),
      trigger: "change",
    },
  ],
  path: [
    {
      required: true,
      message: t("systemApiPermission.fieldPathRequired"),
      trigger: "blur",
    },
  ],
}));

function createEmptyDraft(): CatalogDraft {
  return {
    id: 0,
    name: "",
    code: "",
    module: "",
    method: "GET",
    path: "",
    description: "",
    sort: 0,
    status: 1,
  };
}

function resetForm(permission: ApiPermission | null) {
  Object.assign(form, {
    id: permission?.id ?? 0,
    name: permission?.name ?? "",
    code: permission?.code ?? "",
    module: permission?.module ?? "",
    method: permission?.method ?? "GET",
    path: permission?.path ?? "",
    description: permission?.description ?? "",
    sort: permission?.sort ?? 0,
    status: permission?.status ?? 1,
  });
  formError.value = "";
  void nextTick(() => formRef.value?.clearValidate());
}

function normalizeForm() {
  form.name = form.name.trim();
  form.code = form.code.trim();
  form.module = form.module.trim();
  form.method = form.method.trim().toUpperCase();
  form.path = form.path.trim();
}

function errorMessage(cause: unknown, fallback: string) {
  if (cause && typeof cause === "object") {
    if (
      "message" in cause &&
      typeof cause.message === "string" &&
      cause.message
    ) {
      return cause.message;
    }
    if (
      "response" in cause &&
      cause.response &&
      typeof cause.response === "object" &&
      "data" in cause.response &&
      cause.response.data &&
      typeof cause.response.data === "object" &&
      "message" in cause.response.data &&
      typeof cause.response.data.message === "string"
    ) {
      return cause.response.data.message;
    }
  }
  return fallback;
}

async function save() {
  if (pending.value) return;
  normalizeForm();
  const valid = await formRef.value?.validate().catch(() => false);
  if (!valid || pending.value) return;

  pending.value = true;
  formError.value = "";
  const payload = {
    code: form.code,
    name: form.name,
    module: form.module,
    method: form.method,
    path: form.path,
    description: form.description,
    sort: form.sort,
    status: form.status,
  };

  try {
    if (form.id) {
      await updateApiPermission({ id: form.id, ...payload });
    } else {
      await createApiPermission(payload);
    }
    visible.value = false;
    message(t("systemApiPermission.catalogSaved"), { type: "success" });
    emit("saved");
  } catch (cause) {
    formError.value = errorMessage(
      cause,
      t("systemApiPermission.catalogSaveFailed"),
    );
  } finally {
    pending.value = false;
  }
}

watch(
  [visible, () => props.permission?.id],
  ([isOpen]) => {
    if (isOpen) resetForm(props.permission);
  },
  { immediate: true },
);
</script>

<template>
  <el-dialog
    v-model="visible"
    :title="title"
    width="min(640px, 95vw)"
    :close-on-click-modal="!pending"
    :close-on-press-escape="!pending"
    :show-close="!pending"
    class="catalog-dialog"
  >
    <el-alert
      :title="t('systemApiPermission.dialogNotice')"
      type="info"
      show-icon
      :closable="false"
      class="catalog-dialog__notice"
    />
    <el-alert
      v-if="formError"
      :title="formError"
      type="error"
      show-icon
      :closable="false"
      class="catalog-dialog__error"
    />

    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      :disabled="pending"
      class="catalog-dialog__form"
      @submit.prevent="save"
    >
      <el-row :gutter="16">
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('systemApiPermission.fieldName')" prop="name">
            <el-input
              v-model="form.name"
              maxlength="128"
              clearable
              :placeholder="t('systemApiPermission.fieldNamePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('systemApiPermission.fieldCode')" prop="code">
            <el-input
              v-model="form.code"
              maxlength="128"
              clearable
              :placeholder="t('systemApiPermission.fieldCodePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item
            :label="t('systemApiPermission.fieldModule')"
            prop="module"
          >
            <el-input
              v-model="form.module"
              maxlength="64"
              clearable
              :placeholder="t('systemApiPermission.fieldModulePlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item
            :label="t('systemApiPermission.fieldMethod')"
            prop="method"
          >
            <el-select
              v-model="form.method"
              class="catalog-dialog__field"
              :placeholder="t('systemApiPermission.fieldMethodPlaceholder')"
            >
              <el-option
                v-for="method in methodOptions"
                :key="method"
                :label="method"
                :value="method"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="24">
          <el-form-item :label="t('systemApiPermission.fieldPath')" prop="path">
            <el-input
              v-model="form.path"
              maxlength="255"
              clearable
              :placeholder="t('systemApiPermission.fieldPathPlaceholder')"
            />
          </el-form-item>
        </el-col>
        <el-col :span="24">
          <el-form-item
            :label="t('systemApiPermission.fieldDescription')"
            prop="description"
          >
            <el-input
              v-model="form.description"
              type="textarea"
              :rows="3"
              maxlength="255"
              show-word-limit
              :placeholder="
                t('systemApiPermission.fieldDescriptionPlaceholder')
              "
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('common.sort')" prop="sort">
            <el-input-number
              v-model="form.sort"
              :precision="0"
              class="catalog-dialog__field"
            />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item :label="t('common.status')" prop="status">
            <el-switch
              v-model="form.status"
              :active-value="1"
              :inactive-value="0"
              :active-text="t('common.enabled')"
              :inactive-text="t('common.disabled')"
            />
          </el-form-item>
        </el-col>
      </el-row>
    </el-form>

    <template #footer>
      <el-button :disabled="pending" @click="visible = false">
        {{ t("common.cancel") }}
      </el-button>
      <el-button type="primary" :loading="pending" @click="save">
        {{ t("systemApiPermission.saveCatalogButton") }}
      </el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.catalog-dialog__notice,
.catalog-dialog__error {
  margin-bottom: 16px;
}

.catalog-dialog__form {
  padding-top: 4px;
}

.catalog-dialog__field {
  width: 100%;
}
</style>
