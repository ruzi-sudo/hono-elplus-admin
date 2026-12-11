<script setup lang="tsx">
import { ref, computed } from "vue";
import { useI18n } from "vue-i18n";
import "vue-json-pretty/lib/styles.css";
import VueJsonPretty from "vue-json-pretty";
const { t } = useI18n();

const props = defineProps({
  data: {
    type: Array,
    default: () => []
  }
});

const columns = computed(() => [
  {
    label: t("monitorLogs.ipAddress"),
    prop: "ip"
  },
  {
    label: t("monitorLogs.location"),
    prop: "address"
  },
  {
    label: t("ui.operatingSystem"),
    prop: "system"
  },
  {
    label: t("ui.browser"),
    prop: "browser"
  },
  {
    label: t("ui.userId"),
    prop: "userId"
  },
  {
    label: t("profile.username"),
    prop: "username"
  },
  {
    label: t("monitorLogs.module"),
    prop: "module"
  },
  {
    label: t("monitorLogs.requestTime"),
    prop: "requestTime"
  },
  {
    label: t("monitorLogs.requestMethod"),
    prop: "method"
  },
  {
    label: t("monitorLogs.duration"),
    prop: "takesTime"
  },
  {
    label: t("monitorLogs.requestUrl"),
    prop: "url",
    copy: true
  },
  {
    label: "TraceId",
    prop: "traceId",
    copy: true
  }
]);

const dataList = ref([
  {
    title: "monitorLogs.responseHeaders",
    name: "responseHeaders",
    data: (props.data[0] as any).responseHeaders
  },
  {
    title: "monitorLogs.responseBody",
    name: "responseBody",
    data: (props.data[0] as any).responseBody
  },
  {
    title: "monitorLogs.requestHeaders",
    name: "requestHeaders",
    data: (props.data[0] as any).requestHeaders
  },
  {
    title: "monitorLogs.requestBody",
    name: "requestBody",
    data: (props.data[0] as any).requestBody
  }
]);
</script>

<template>
  <div>
    <el-scrollbar>
      <PureDescriptions border :data="data" :columns="columns" :column="5" />
    </el-scrollbar>
    <el-tabs :modelValue="'responseBody'" type="border-card" class="mt-4">
      <el-tab-pane
        v-for="(item, index) in dataList"
        :key="index"
        :name="item.name"
        :label="t(item.title)"
      >
        <el-scrollbar max-height="calc(100vh - 240px)">
          <vue-json-pretty v-model:data="item.data" />
        </el-scrollbar>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>
