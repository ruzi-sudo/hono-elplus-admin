import dayjs from "dayjs";
import { message } from "@/utils/message";
import { getOnlineLogsList, forceOffline } from "@/api/system";
import { reactive, ref, onMounted, toRaw } from "vue";
import type { PaginationProps } from "@pureadmin/table";

export function useRole() {
  const form = reactive({
    username: "",
  });
  const dataList = ref([]);
  const loading = ref(true);
  const pagination = reactive<PaginationProps>({
    total: 0,
    pageSize: 10,
    currentPage: 1,
    background: true,
  });
  const sortState = reactive<{ sortBy?: "loginTime"; sortOrder?: "asc" | "desc" }>({});
  const columns: TableColumnList = [
    {
      label: "序号",
      prop: "id",
      minWidth: 60,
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
      label: "登录时间",
      prop: "loginTime",
      minWidth: 180,
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ loginTime }) =>
        dayjs(loginTime).format("YYYY-MM-DD HH:mm:ss"),
    },
    {
      label: "操作",
      fixed: "right",
      width: 100,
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
    sortState.sortOrder = order === "ascending" ? "asc" : order === "descending" ? "desc" : undefined;
    pagination.currentPage = 1;
    onSearch();
  }

  async function handleOffline(row) {
    try {
      await forceOffline({ id: row.id });
      message(`${row.username}已被强制下线`, { type: "success" });
      onSearch();
    } catch (error: any) {
      message(error?.message || "强退失败", { type: "error" });
    }
  }

  async function onSearch() {
    loading.value = true;
    try {
      const sort =
        sortState.sortBy && sortState.sortOrder
          ? `${sortState.sortBy},${sortState.sortOrder}`
          : undefined;
      const { data, pagination: pageInfo } = await getOnlineLogsList({
        ...toRaw(form),
        sort,
        page: pagination.currentPage,
        limit: pagination.pageSize,
      });
      dataList.value = data;
      pagination.total = pageInfo.total;
      pagination.pageSize = pageInfo.limit;
      pagination.currentPage = pageInfo.page;
    } catch (error: any) {
      message(error?.message || "查询在线用户失败", { type: "error" });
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
    onSearch,
    resetForm,
    handleOffline,
    handleSizeChange,
    handleCurrentChange,
    handleSortChange,
  };
}
