import dayjs from "dayjs";
import { useI18n } from "vue-i18n";
import { message } from "@/utils/message";
import { $t } from "@/plugins/i18n";
import { getOnlineLogsList, forceOffline } from "@/api/system";
import { reactive, ref, onMounted, toRaw } from "vue";
import type { PaginationProps } from "@pureadmin/table";

export function useRole() {
  const { t } = useI18n();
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
  const sortState = reactive<{
    sortBy?: "loginTime";
    sortOrder?: "asc" | "desc";
  }>({});
  const columns: TableColumnList = [
    {
      label: $t("common.index"),
      prop: "id",
      minWidth: 60,
    },
    {
      label: $t("common.userId"),
      prop: "userId",
      minWidth: 70,
    },
    {
      label: $t("common.username"),
      prop: "username",
      minWidth: 100,
    },
    {
      label: $t("monitor.online.loginIp"),
      prop: "ip",
      minWidth: 140,
    },
    {
      label: $t("monitor.online.loginLocation"),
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
    {
      label: $t("monitor.online.sessionState"),
      prop: "sessionState",
      minWidth: 110,
      cellRenderer: ({ row, props }) => (
        <el-tag
          size={props.size}
          type={row.sessionState === "idle" ? "info" : "success"}
          effect="plain"
        >
          {row.sessionState === "idle"
            ? t("monitor.online.stateIdle")
            : t("monitor.online.stateActive")}
        </el-tag>
      ),
    },
    {
      label: $t("monitor.online.loginTime"),
      prop: "loginTime",
      minWidth: 180,
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ loginTime }) =>
        dayjs(loginTime).format("YYYY-MM-DD HH:mm:ss"),
    },
    {
      label: $t("common.operation"),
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
    sortState.sortOrder =
      order === "ascending"
        ? "asc"
        : order === "descending"
          ? "desc"
          : undefined;
    pagination.currentPage = 1;
    onSearch();
  }

  async function handleOffline(row) {
    try {
      await forceOffline({ id: row.id });
      message(
        t("monitor.online.forceLogoutSuccess", { username: row.username }),
        { type: "success" },
      );
      onSearch();
    } catch (error: any) {
      message(error?.message || t("monitor.online.forceLogoutFailed"), {
        type: "error",
      });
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
      message(error?.message || t("monitor.online.queryFailed"), {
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
    onSearch,
    resetForm,
    handleOffline,
    handleSizeChange,
    handleCurrentChange,
    handleSortChange,
  };
}
