<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { useDark, useECharts } from "@pureadmin/utils";
import { type PropType, ref, computed, watch, nextTick } from "vue";

const props = defineProps({
  requireData: {
    type: Array as PropType<Array<number>>,
    default: () => [],
  },
  questionData: {
    type: Array as PropType<Array<number>>,
    default: () => [],
  },
});

const { t, locale } = useI18n();
const { isDark } = useDark();

const theme = computed(() => (isDark.value ? "dark" : "light"));

const chartRef = ref();
const { setOptions } = useECharts(chartRef, {
  theme,
});

watch(
  [() => props.requireData, () => props.questionData, locale],
  async () => {
    await nextTick(); // 确保DOM更新完成后再执行
    const requiredLabel = t("welcome.requiredPeople");
    const questionLabel = t("welcome.questionCount");
    setOptions({
      container: ".bar-card",
      color: ["#41b6ff", "#e85f33"],
      tooltip: {
        trigger: "axis",
        axisPointer: {
          type: "none",
        },
      },
      grid: {
        top: "20px",
        left: "50px",
        right: 0,
      },
      legend: {
        data: [requiredLabel, questionLabel],
        textStyle: {
          color: "#606266",
          fontSize: "0.875rem",
        },
        bottom: 0,
      },
      xAxis: [
        {
          type: "category",
          data: [
            t("welcome.weekDays.mon"),
            t("welcome.weekDays.tue"),
            t("welcome.weekDays.wed"),
            t("welcome.weekDays.thu"),
            t("welcome.weekDays.fri"),
            t("welcome.weekDays.sat"),
            t("welcome.weekDays.sun"),
          ],
          axisLabel: {
            fontSize: "0.875rem",
          },
          axisPointer: {
            type: "shadow",
          },
        },
      ],
      yAxis: [
        {
          type: "value",
          axisLabel: {
            fontSize: "0.875rem",
          },
          splitLine: {
            show: false, // 去网格线
          },
        },
      ],
      series: [
        {
          name: requiredLabel,
          type: "bar",
          barWidth: 10,
          itemStyle: {
            color: "#41b6ff",
            borderRadius: [10, 10, 0, 0],
          },
          data: props.requireData,
        },
        {
          name: questionLabel,
          type: "bar",
          barWidth: 10,
          itemStyle: {
            color: "#e86033ce",
            borderRadius: [10, 10, 0, 0],
          },
          data: props.questionData,
        },
      ],
    });
  },
  {
    deep: true,
    immediate: true,
  },
);
</script>

<template>
  <div ref="chartRef" style="width: 100%; height: 365px" />
</template>
