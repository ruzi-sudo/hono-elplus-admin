import { tableData } from "../../data";
import { delay } from "@pureadmin/utils";
import { computed, ref, onMounted, reactive } from "vue";
import { useI18n } from "vue-i18n";
import type { PaginationProps } from "@pureadmin/table";
import ThumbUp from "~icons/ri/thumb-up-line";
import Hearts from "~icons/ri/hearts-line";
import Empty from "./empty.svg?component";

export function useColumns() {
  const { t } = useI18n();
  const dataList = ref([]);
  const loading = ref(true);
  const columns = computed<TableColumnList>(() => [
    {
      sortable: true,
      label: t("common.index"),
      prop: "id",
    },
    {
      sortable: true,
      label: t("welcome.requiredPeople"),
      prop: "requiredNumber",
      filterMultiple: false,
      filterClassName: "pure-table-filter",
      filters: [
        { text: "≥16000", value: "more" },
        { text: "<16000", value: "less" },
      ],
      filterMethod: (value, { requiredNumber }) => {
        return value === "more"
          ? requiredNumber >= 16000
          : requiredNumber < 16000;
      },
    },
    {
      sortable: true,
      label: t("welcome.questionCount"),
      prop: "questionNumber",
    },
    {
      sortable: true,
      label: t("welcome.resolveCount"),
      prop: "resolveNumber",
    },
    {
      sortable: true,
      label: t("welcome.satisfaction"),
      minWidth: 100,
      prop: "satisfaction",
      cellRenderer: ({ row }) => (
        <div class="flex justify-center w-full">
          <span class="flex items-center w-15">
            <span class="ml-auto mr-2">{row.satisfaction}%</span>
            <iconify-icon-offline
              icon={row.satisfaction > 98 ? Hearts : ThumbUp}
              color="#e85f33"
            />
          </span>
        </div>
      ),
    },
    {
      sortable: true,
      label: t("welcome.statDate"),
      prop: "date",
    },
    {
      label: t("common.operation"),
      fixed: "right",
      slot: "operation",
    },
  ]);

  /** 分页配置 */
  const pagination = reactive<PaginationProps>({
    pageSize: 10,
    currentPage: 1,
    layout: "prev, pager, next",
    total: 0,
    align: "center",
  });

  function onCurrentChange(page: number) {
    console.log("onCurrentChange", page);
    loading.value = true;
    delay(300).then(() => {
      loading.value = false;
    });
  }

  onMounted(() => {
    dataList.value = tableData;
    pagination.total = dataList.value.length;
    loading.value = false;
  });

  return {
    Empty,
    loading,
    columns,
    dataList,
    pagination,
    onCurrentChange,
  };
}
