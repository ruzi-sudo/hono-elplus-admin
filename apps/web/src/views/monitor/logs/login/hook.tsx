import dayjs from "dayjs";
import { statusFilter } from "@/views/system/request-payload";
import { message } from "@/utils/message";
import { getKeyList } from "@pureadmin/utils";
import { getLoginLogsList, deleteLoginLogs, clearLoginLogs } from "@/api/system";
import { usePublicHooks } from "@/views/system/hooks";
import type { PaginationProps } from "@pureadmin/table";
import { type Ref, reactive, ref, onMounted, toRaw, computed } from "vue";
import { useI18n } from "vue-i18n";

export function useRole(tableRef: Ref) {
  const { t } = useI18n();
  const form = reactive({
    username: "",
    status: "",
    loginTime: ""
  });
  const dataList = ref([]);
  const loading = ref(true);
  const selectedNum = ref(0);
  const { tagStyle } = usePublicHooks();

  const pagination = reactive<PaginationProps>({
    total: 0,
    pageSize: 10,
    currentPage: 1,
    background: true
  });
  const sortState = reactive<{ sortBy?: "loginTime"; sortOrder?: "asc" | "desc" }>({});
  const columns = computed<TableColumnList>(() => [
    {
      label: t("monitorLogs.selection"), // 如果需要表格多选，此处label必须设置
      type: "selection",
      fixed: "left",
      reserveSelection: true // 数据刷新后保留选项
    },
    {
      label: t("ui.sequence"),
      prop: "id",
      minWidth: 70
    },
    {
      label: t("ui.userId"),
      prop: "userId",
      minWidth: 70
    },
    {
      label: t("profile.username"),
      prop: "username",
      minWidth: 100
    },
    {
      label: t("ui.loginIp"),
      prop: "ip",
      minWidth: 140
    },
    {
      label: t("ui.loginLocation"),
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
    {
      label: t("monitorLogs.loginStatus"),
      prop: "status",
      minWidth: 100,
      cellRenderer: ({ row, props }) => (
        <el-tag size={props.size} style={tagStyle.value(row.status)}>
          {t(row.status === 1 ? "monitorLogs.success" : "monitorLogs.failure")}
        </el-tag>
      )
    },
    {
      label: t("monitorLogs.loginBehavior"),
      prop: "behavior",
      minWidth: 100
    },
    {
      label: t("ui.loginTime"),
      prop: "loginTime",
      minWidth: 180,
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ loginTime }) => dayjs(loginTime).format("YYYY-MM-DD HH:mm:ss")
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

  /** 批量删除 */
  async function onbatchDel() {
    const curSelected = tableRef.value.getTableRef().getSelectionRows();
    const ids = getKeyList(curSelected, "id");
    if (!ids.length) return message(t("monitorLogs.selectToDelete"), { type: "warning" });
    const { code } = await deleteLoginLogs({ ids });
    if (code === 0) {
      message(t("monitorLogs.deleted", { count: ids.length }), { type: "success" });
      tableRef.value.getTableRef().clearSelection();
      onSearch();
    }
  }

  /** 清空日志 */
  async function clearAll() {
    const { code } = await clearLoginLogs();
    if (code === 0) {
      message(t("monitorLogs.loginCleared"), { type: "success" });
      onSearch();
    }
  }

  async function onSearch() {
    loading.value = true;
    const { code, data } = await getLoginLogsList({
      ...toRaw(form),
      status: statusFilter(form.status),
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
    clearAll,
    resetForm,
    onbatchDel,
    handleSizeChange,
    onSelectionCancel,
    handleCurrentChange,
    handleSortChange,
    handleSelectionChange
  };
}
