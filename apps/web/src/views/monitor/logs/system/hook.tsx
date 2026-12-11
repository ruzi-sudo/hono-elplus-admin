import dayjs from "dayjs";
import Detail from "./detail.vue";
import { message } from "@/utils/message";
import { addDialog } from "@/components/ReDialog";
import type { PaginationProps } from "@pureadmin/table";
import { type Ref, reactive, ref, onMounted, toRaw, computed } from "vue";
import { useI18n } from "vue-i18n";
import { getKeyList, useCopyToClipboard } from "@pureadmin/utils";
import {
  getSystemLogsList,
  getSystemLogsDetail,
  deleteSystemLogs,
  clearSystemLogs
} from "@/api/system";
import Info from "~icons/ri/question-line";

export function useRole(tableRef: Ref) {
  const { t } = useI18n();
  const form = reactive({
    module: "",
    requestTime: ""
  });
  const dataList = ref([]);
  const loading = ref(true);
  const selectedNum = ref(0);
  const { copied, update } = useCopyToClipboard();

  const pagination = reactive<PaginationProps>({
    total: 0,
    pageSize: 10,
    currentPage: 1,
    background: true
  });
  const sortState = reactive<{ sortBy?: "requestTime"; sortOrder?: "asc" | "desc" }>({});

  // const getLevelType = (type, text = false) => {
  //   switch (type) {
  //     case 0:
  //       return text ? "debug" : "primary";
  //     case 1:
  //       return text ? "info" : "success";
  //     case 2:
  //       return text ? "warn" : "info";
  //     case 3:
  //       return text ? "error" : "warning";
  //     case 4:
  //       return text ? "fatal" : "danger";
  //   }
  // };

  const columns = computed<TableColumnList>(() => [
    {
      label: t("monitorLogs.selection"), // 如果需要表格多选，此处label必须设置
      type: "selection",
      fixed: "left",
      reserveSelection: true // 数据刷新后保留选项
    },
    {
      label: "ID",
      prop: "id",
      minWidth: 70
    },
    {
      label: t("ui.userId"),
      prop: "userId",
      minWidth: 70
    },
    {
      label: t("monitorLogs.module"),
      prop: "module",
      minWidth: 100
    },
    {
      headerRenderer: () => (
        <span class="flex-c">
          {t("monitorLogs.requestUrl")}
          <iconify-icon-offline
            icon={Info}
            class="ml-1 cursor-help"
            v-tippy={{
              content: t("monitorLogs.copyUrlHint")
            }}
          />
        </span>
      ),
      prop: "url",
      minWidth: 140
    },
    {
      label: t("monitorLogs.requestMethod"),
      prop: "method",
      minWidth: 140
    },
    {
      label: t("monitorLogs.ipAddress"),
      prop: "ip",
      minWidth: 100
    },
    {
      label: t("monitorLogs.location"),
      prop: "address",
      minWidth: 140
    },
    {
      label: t("ui.operatingSystem"),
      prop: "system",
      minWidth: 100
    },
    {
      label: t("ui.browser"),
      prop: "browser",
      minWidth: 100
    },
    // {
    //   label: "级别",
    //   prop: "level",
    //   minWidth: 90,
    //   cellRenderer: ({ row, props }) => (
    //     <el-tag size={props.size} type={getLevelType(row.level)} effect="plain">
    //       {getLevelType(row.level, true)}
    //     </el-tag>
    //   )
    // },
    {
      label: t("monitorLogs.duration"),
      prop: "takesTime",
      minWidth: 100,
      cellRenderer: ({ row, props }) => (
        <el-tag
          size={props.size}
          type={row.takesTime < 1000 ? "success" : "warning"}
          effect="plain"
        >
          {row.takesTime} ms
        </el-tag>
      )
    },
    {
      label: t("monitorLogs.requestTime"),
      prop: "requestTime",
      minWidth: 180,
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ requestTime }) => dayjs(requestTime).format("YYYY-MM-DD HH:mm:ss")
    },
    {
      label: t("ui.actions"),
      fixed: "right",
      slot: "operation"
    }
  ]);

  function handleSizeChange(val: number) {
    pagination.pageSize = val;
    pagination.currentPage = 1;
    onSearch();
  }

  function handleCurrentChange(val: number) {
    pagination.currentPage = val;
    onSearch();
  }

  function handleSortChange({ prop, order }) {
    sortState.sortBy = order ? prop : undefined;
    sortState.sortOrder =
      order === "ascending" ? "asc" : order === "descending" ? "desc" : undefined;
    pagination.currentPage = 1;
    onSearch();
  }

  /** 当CheckBox选择项发生变化时会触发该事件 */
  function handleSelectionChange(val) {
    selectedNum.value = val.length;
    // 重置表格高度
    tableRef.value.setAdaptive();
  }

  /** 取消选择 */
  function onSelectionCancel() {
    selectedNum.value = 0;
    // 用于多选表格，清空用户的选择
    tableRef.value.getTableRef().clearSelection();
  }

  /** 拷贝请求接口，表格单元格被双击时触发 */
  function handleCellDblclick({ url }, { property }) {
    if (property !== "url") return;
    update(url);
    copied.value
      ? message(t("common.copySuccess"), { type: "success" })
      : message(t("common.copyFailed"), { type: "warning" });
  }

  /** 批量删除 */
  async function onbatchDel() {
    const curSelected = tableRef.value.getTableRef().getSelectionRows();
    const ids = getKeyList(curSelected, "id");
    if (!ids.length) return message(t("monitorLogs.selectToDelete"), { type: "warning" });
    const { code } = await deleteSystemLogs({ ids });
    if (code === 0) {
      message(t("monitorLogs.deleted", { count: ids.length }), { type: "success" });
      tableRef.value.getTableRef().clearSelection();
      onSearch();
    }
  }

  /** 清空日志 */
  async function clearAll() {
    const { code } = await clearSystemLogs();
    if (code === 0) {
      message(t("monitorLogs.systemCleared"), { type: "success" });
      onSearch();
    }
  }

  function onDetail(row) {
    getSystemLogsDetail({ id: row.id }).then(res => {
      addDialog({
        get title() {
          return t("monitorLogs.systemDetails");
        },
        fullscreen: true,
        hideFooter: true,
        contentRenderer: () => Detail,
        props: {
          data: [res]
        }
      });
    });
  }

  async function onSearch() {
    loading.value = true;
    const { code, data } = await getSystemLogsList({
      ...toRaw(form),
      ...sortState,
      pageNum: pagination.currentPage,
      pageSize: pagination.pageSize
    });
    if (code === 0) {
      dataList.value = data.list;
      pagination.total = data.total;
      pagination.pageSize = data.pageSize;
      pagination.currentPage = data.currentPage;
    }

    setTimeout(() => {
      loading.value = false;
    }, 500);
  }

  const resetForm = formEl => {
    if (!formEl) return;
    formEl.resetFields();
    onSearch();
  };

  onMounted(() => {
    onSearch();
  });

  return {
    form,
    loading,
    columns,
    dataList,
    pagination,
    selectedNum,
    onSearch,
    onDetail,
    clearAll,
    resetForm,
    onbatchDel,
    handleSizeChange,
    onSelectionCancel,
    handleCellDblclick,
    handleCurrentChange,
    handleSortChange,
    handleSelectionChange
  };
}
