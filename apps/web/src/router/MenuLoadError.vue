<script setup lang="ts">
import { shallowRef } from "vue";
import { useRoute, useRouter } from "vue-router";
import { useI18n } from "vue-i18n";
import noServer from "@/assets/status/500.svg?component";

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const retrying = shallowRef(false);

async function retry() {
  if (retrying.value) return;
  retrying.value = true;
  const redirect = route.query.redirect;
  const target =
    typeof redirect === "string" &&
    redirect.startsWith("/") &&
    !redirect.startsWith("//") &&
    !redirect.startsWith("/error/menu-load")
      ? redirect
      : "/";
  try {
    await router.replace(target);
  } finally {
    retrying.value = false;
  }
}
</script>

<template>
  <div class="flex-c flex-col md:flex-row min-h-full w-full p-4 md:p-0">
    <noServer />
    <div class="mt-8 md:ml-12 md:mt-0 text-center md:text-left">
      <h1 class="font-medium text-2xl mb-4! dark:text-white">
        {{ t("routeFeedback.menuLoadFailed") }}
      </h1>
      <p role="alert" class="text-xl mb-4! text-gray-500">{{ t("routeFeedback.menuLoadHint") }}</p>
      <el-button type="primary" :loading="retrying" @click="retry">{{
        t("routeFeedback.retry")
      }}</el-button>
    </div>
  </div>
</template>
