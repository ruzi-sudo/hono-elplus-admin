<script setup lang="tsx">
import { computed } from "vue";
import { useI18n } from "vue-i18n";
import "vue-json-pretty/lib/styles.css";
import VueJsonPretty from "vue-json-pretty";

const props = defineProps({
  data: {
    type: Array,
    default: () => [],
  },
});

const { t } = useI18n();

const columns = computed(() => [
  {
    label: t("monitor.systemLog.ipAddress"),
    prop: "ip",
  },
  {
    label: t("monitor.systemLog.location"),
    prop: "address",
  },
  {
    label: t("monitor.online.os"),
    prop: "system",
  },
  {
    label: t("monitor.online.browser"),
    prop: "browser",
  },
  {
    label: t("common.userId"),
    prop: "userId",
  },
  {
    label: t("common.username"),
    prop: "username",
  },
  {
    label: t("monitor.systemLog.module"),
    prop: "module",
  },
  {
    label: t("monitor.systemLog.requestTime"),
    prop: "requestTime",
  },
  {
    label: t("monitor.systemLog.requestMethod"),
    prop: "method",
  },
  {
    label: t("monitor.systemLog.takesTime"),
    prop: "takesTime",
  },
  {
    label: t("monitor.systemLog.requestUrl"),
    prop: "url",
    copy: true,
  },
  {
    label: t("monitor.systemLog.traceId"),
    prop: "traceId",
    copy: true,
  },
]);

const dataList = computed(() => {
  const row = (props.data[0] as any) ?? {};
  return [
    {
      title: t("monitor.systemLog.responseHeaders"),
      name: "responseHeaders",
      data: row.responseHeaders,
    },
    {
      title: t("monitor.systemLog.responseBody"),
      name: "responseBody",
      data: row.responseBody,
    },
    {
      title: t("monitor.systemLog.requestHeaders"),
      name: "requestHeaders",
      data: row.requestHeaders,
    },
    {
      title: t("monitor.systemLog.requestBody"),
      name: "requestBody",
      data: row.requestBody,
    },
  ];
});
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
        :label="item.title"
      >
        <el-scrollbar max-height="calc(100vh - 240px)">
          <vue-json-pretty :data="item.data" />
        </el-scrollbar>
      </el-tab-pane>
    </el-tabs>
  </div>
</template>
