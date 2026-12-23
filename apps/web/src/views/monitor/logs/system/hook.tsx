import dayjs from "dayjs";
import { useI18n } from "vue-i18n";
import Detail from "./detail.vue";
import { message } from "@/utils/message";
import { $t } from "@/plugins/i18n";
import { addDialog } from "@/components/ReDialog";
import type { PaginationProps } from "@pureadmin/table";
import { type Ref, reactive, ref, onMounted } from "vue";
import { getKeyList, useCopyToClipboard } from "@pureadmin/utils";
import {
  getSystemLogsList,
  getSystemLogsDetail,
  deleteSystemLogs,
  clearSystemLogs,
} from "@/api/system";
import Info from "~icons/ri/question-line";

export function useRole(tableRef: Ref) {
  const { t } = useI18n();
  const form = reactive({
    module: "",
    requestTime: "",
  });
  const dataList = ref([]);
  const loading = ref(true);
  const selectedNum = ref(0);
  const { copied, update } = useCopyToClipboard();

  const pagination = reactive<PaginationProps>({
    total: 0,
    pageSize: 10,
    currentPage: 1,
    background: true,
  });
  const sortState = reactive<{
    sortBy?: "requestTime";
    sortOrder?: "asc" | "desc";
  }>({});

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

  const columns: TableColumnList = [
    {
      label: $t("systemUser.selectionCol"), // 如果需要表格多选，此处label必须设置
      type: "selection",
      fixed: "left",
      reserveSelection: true, // 数据刷新后保留选项
    },
    {
      label: $t("common.id"),
      prop: "id",
      minWidth: 70,
    },
    {
      label: $t("common.userId"),
      prop: "userId",
      minWidth: 70,
    },
    {
      label: $t("monitor.systemLog.module"),
      prop: "module",
      minWidth: 100,
    },
    {
      label: $t("monitor.systemLog.requestUrl"),
      headerRenderer: () => (
        <span class="flex-c">
          {t("monitor.systemLog.requestUrl")}
          <iconify-icon-offline
            icon={Info}
            class="ml-1 cursor-help"
            v-tippy={{
              content: t("monitor.systemLog.doubleClickCopyTip"),
            }}
          />
        </span>
      ),
      prop: "url",
      minWidth: 140,
    },
    {
      label: $t("monitor.systemLog.requestMethod"),
      prop: "method",
      minWidth: 140,
    },
    {
      label: $t("monitor.systemLog.ipAddress"),
      prop: "ip",
      minWidth: 100,
    },
    {
      label: $t("monitor.systemLog.location"),
      prop: "address",
      minWidth: 140,
    },
    {
      label: $t("monitor.online.os"),
      prop: "system",
      minWidth: 100,
    },
    {
      label: $t("monitor.online.browser"),
      prop: "browser",
      minWidth: 100,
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
      label: $t("monitor.systemLog.takesTime"),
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
      ),
    },
    {
      label: $t("monitor.systemLog.requestTime"),
      prop: "requestTime",
      minWidth: 180,
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ requestTime }) =>
        dayjs(requestTime).format("YYYY-MM-DD HH:mm:ss"),
    },
    {
      label: $t("common.operation"),
      fixed: "right",
      slot: "operation",
    },
  ];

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
      order === "ascending"
        ? "asc"
        : order === "descending"
          ? "desc"
          : undefined;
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
      ? message(t("common.copySuccess", { text: url }), { type: "success" })
      : message(t("common.copyFailed"), { type: "warning" });
  }

  /** 批量删除 */
  async function onbatchDel() {
    const curSelected = tableRef.value.getTableRef().getSelectionRows();
    const ids = getKeyList(curSelected, "id");
    if (!ids.length)
      return message(t("monitor.loginLog.selectLogsToDelete"), {
        type: "warning",
      });
    try {
      await deleteSystemLogs({ ids });
      message(t("monitor.loginLog.deletedLogs", { count: ids.length }), {
        type: "success",
      });
      tableRef.value.getTableRef().clearSelection();
      onSearch();
    } catch (error: any) {
      message(error?.message || t("common.deleteFailed"), { type: "error" });
    }
  }

  /** 清空日志 */
  async function clearAll() {
    try {
      await clearSystemLogs();
      message(t("monitor.systemLog.clearedAll"), { type: "success" });
      onSearch();
    } catch (error: any) {
      message(error?.message || t("monitor.loginLog.clearFailed"), {
        type: "error",
      });
    }
  }

  function onDetail(row) {
    getSystemLogsDetail({ id: row.id })
      .then(({ data }) => {
        addDialog({
          title: t("monitor.systemLog.detailTitle"),
          fullscreen: true,
          hideFooter: true,
          contentRenderer: () => Detail,
          props: {
            data: [data],
          },
        });
      })
      .catch((error: any) => {
        message(error?.message || t("monitor.systemLog.loadDetailFailed"), {
          type: "error",
        });
      });
  }

  async function onSearch() {
    loading.value = true;
    try {
      const sort =
        sortState.sortBy && sortState.sortOrder
          ? `${sortState.sortBy},${sortState.sortOrder}`
          : undefined;
      const [rawStart, rawEnd] = Array.isArray(form.requestTime)
        ? form.requestTime
        : [];
      const startTime = rawStart ? new Date(rawStart).toISOString() : undefined;
      const endTime = rawEnd ? new Date(rawEnd).toISOString() : undefined;
      const { data, pagination: pageInfo } = await getSystemLogsList({
        module: form.module,
        startTime,
        endTime,
        sort,
        page: pagination.currentPage,
        limit: pagination.pageSize,
      });
      dataList.value = data;
      pagination.total = pageInfo.total;
      pagination.pageSize = pageInfo.limit;
      pagination.currentPage = pageInfo.page;
    } catch (error: any) {
      message(error?.message || t("monitor.systemLog.queryFailed"), {
        type: "error",
      });
    } finally {
      setTimeout(() => {
        loading.value = false;
      }, 500);
    }
  }

  const resetForm = (formEl) => {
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
    handleSelectionChange,
  };
}
