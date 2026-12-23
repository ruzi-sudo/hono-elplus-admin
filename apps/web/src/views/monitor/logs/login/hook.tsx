import dayjs from "dayjs";
import { message } from "@/utils/message";
import { getKeyList } from "@pureadmin/utils";
import {
  getLoginLogsList,
  deleteLoginLogs,
  clearLoginLogs,
} from "@/api/system";
import { usePublicHooks } from "@/views/system/hooks";
import type { PaginationProps } from "@pureadmin/table";
import { type Ref, reactive, ref, onMounted } from "vue";

export function useRole(tableRef: Ref) {
  const form = reactive({
    username: "",
    status: "",
    loginTime: "",
  });
  const dataList = ref([]);
  const loading = ref(true);
  const selectedNum = ref(0);
  const { tagStyle } = usePublicHooks();

  const pagination = reactive<PaginationProps>({
    total: 0,
    pageSize: 10,
    currentPage: 1,
    background: true,
  });
  const sortState = reactive<{
    sortBy?: "loginTime";
    sortOrder?: "asc" | "desc";
  }>({});
  const columns: TableColumnList = [
    {
      label: "勾选列", // 如果需要表格多选，此处label必须设置
      type: "selection",
      fixed: "left",
      reserveSelection: true, // 数据刷新后保留选项
    },
    {
      label: "序号",
      prop: "id",
      minWidth: 70,
    },
    {
      label: "用户ID",
      prop: "userId",
      minWidth: 70,
    },
    {
      label: "用户名",
      prop: "username",
      minWidth: 100,
    },
    {
      label: "登录 IP",
      prop: "ip",
      minWidth: 140,
    },
    {
      label: "登录地点",
      prop: "address",
      minWidth: 140,
    },
    {
      label: "操作系统",
      prop: "system",
      minWidth: 100,
    },
    {
      label: "浏览器类型",
      prop: "browser",
      minWidth: 100,
    },
    {
      label: "登录状态",
      prop: "status",
      minWidth: 100,
      cellRenderer: ({ row, props }) => (
        <el-tag size={props.size} style={tagStyle.value(row.status)}>
          {row.status === 1 ? "成功" : "失败"}
        </el-tag>
      ),
    },
    {
      label: "登录行为",
      prop: "behavior",
      minWidth: 100,
    },
    {
      label: "登录时间",
      prop: "loginTime",
      minWidth: 180,
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ loginTime }) =>
        dayjs(loginTime).format("YYYY-MM-DD HH:mm:ss"),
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

  /** 批量删除 */
  async function onbatchDel() {
    const curSelected = tableRef.value.getTableRef().getSelectionRows();
    const ids = getKeyList(curSelected, "id");
    if (!ids.length)
      return message("请先选择要删除的日志", { type: "warning" });
    try {
      await deleteLoginLogs({ ids });
      message(`已删除 ${ids.length} 条日志`, { type: "success" });
      tableRef.value.getTableRef().clearSelection();
      onSearch();
    } catch (error: any) {
      message(error?.message || "删除失败", { type: "error" });
    }
  }

  /** 清空日志 */
  async function clearAll() {
    try {
      await clearLoginLogs();
      message("已清空所有登录日志", { type: "success" });
      onSearch();
    } catch (error: any) {
      message(error?.message || "清空失败", { type: "error" });
    }
  }

  async function onSearch() {
    loading.value = true;
    try {
      const sort =
        sortState.sortBy && sortState.sortOrder
          ? `${sortState.sortBy},${sortState.sortOrder}`
          : undefined;
      const [rawStart, rawEnd] = Array.isArray(form.loginTime)
        ? form.loginTime
        : [];
      const startTime = rawStart ? new Date(rawStart).toISOString() : undefined;
      const endTime = rawEnd ? new Date(rawEnd).toISOString() : undefined;
      const { data, pagination: pageInfo } = await getLoginLogsList({
        username: form.username,
        status: form.status,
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
      message(error?.message || "查询登录日志失败", { type: "error" });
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
    clearAll,
    resetForm,
    onbatchDel,
    handleSizeChange,
    onSelectionCancel,
    handleCurrentChange,
    handleSortChange,
    handleSelectionChange,
  };
}
