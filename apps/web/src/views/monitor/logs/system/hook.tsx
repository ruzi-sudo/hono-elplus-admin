import dayjs from "dayjs";
import Detail from "./detail.vue";
import { message } from "@/utils/message";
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
      label: "勾选列", // 如果需要表格多选，此处label必须设置
      type: "selection",
      fixed: "left",
      reserveSelection: true, // 数据刷新后保留选项
    },
    {
      label: "ID",
      prop: "id",
      minWidth: 70,
    },
    {
      label: "用户ID",
      prop: "userId",
      minWidth: 70,
    },
    {
      label: "所属模块",
      prop: "module",
      minWidth: 100,
    },
    {
      headerRenderer: () => (
        <span class="flex-c">
          请求接口
          <iconify-icon-offline
            icon={Info}
            class="ml-1 cursor-help"
            v-tippy={{
              content: "双击下面请求接口进行拷贝",
            }}
          />
        </span>
      ),
      prop: "url",
      minWidth: 140,
    },
    {
      label: "请求方法",
      prop: "method",
      minWidth: 140,
    },
    {
      label: "IP 地址",
      prop: "ip",
      minWidth: 100,
    },
    {
      label: "地点",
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
      label: "请求耗时",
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
      label: "请求时间",
      prop: "requestTime",
      minWidth: 180,
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ requestTime }) =>
        dayjs(requestTime).format("YYYY-MM-DD HH:mm:ss"),
    },
    {
      label: "操作",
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
      ? message(`${url} 已拷贝`, { type: "success" })
      : message("拷贝失败", { type: "warning" });
  }

  /** 批量删除 */
  async function onbatchDel() {
    const curSelected = tableRef.value.getTableRef().getSelectionRows();
    const ids = getKeyList(curSelected, "id");
    if (!ids.length)
      return message("请先选择要删除的日志", { type: "warning" });
    try {
      await deleteSystemLogs({ ids });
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
      await clearSystemLogs();
      message("已清空所有系统日志", { type: "success" });
      onSearch();
    } catch (error: any) {
      message(error?.message || "清空失败", { type: "error" });
    }
  }

  function onDetail(row) {
    getSystemLogsDetail({ id: row.id })
      .then(({ data }) => {
        addDialog({
          title: "系统日志详情",
          fullscreen: true,
          hideFooter: true,
          contentRenderer: () => Detail,
          props: {
            data: [data],
          },
        });
      })
      .catch((error: any) => {
        message(error?.message || "加载日志详情失败", { type: "error" });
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
      message(error?.message || "查询系统日志失败", { type: "error" });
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
