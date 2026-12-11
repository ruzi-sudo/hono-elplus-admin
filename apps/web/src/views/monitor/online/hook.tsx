import dayjs from "dayjs";
import { message } from "@/utils/message";
import { getOnlineLogsList, forceOffline } from "@/api/system";
import { reactive, ref, onMounted, toRaw, computed } from "vue";
import { useI18n } from "vue-i18n";
import type { PaginationProps } from "@pureadmin/table";

export function useRole() {
  const { t } = useI18n();
  const form = reactive({
    username: ""
  });
  const dataList = ref([]);
  const loading = ref(true);
  const pagination = reactive<PaginationProps>({
    total: 0,
    pageSize: 10,
    currentPage: 1,
    background: true
  });
  const sortState = reactive<{ sortBy?: "loginTime"; sortOrder?: "asc" | "desc" }>({});
  const columns = computed<TableColumnList>(() => [
    {
      label: t("ui.sequence"),
      prop: "id",
      minWidth: 60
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
      label: t("ui.loginTime"),
      prop: "loginTime",
      minWidth: 180,
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ loginTime }) => dayjs(loginTime).format("YYYY-MM-DD HH:mm:ss")
    },
    {
      label: t("ui.actions"),
      fixed: "right",
      width: 100,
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

  async function handleOffline(row) {
    const { code } = await forceOffline({ id: row.id });
    if (code === 0) {
      message(t("ui.offlineSuccess", { username: row.username }), { type: "success" });
      onSearch();
    }
  }

  async function onSearch() {
    loading.value = true;
    const { code, data } = await getOnlineLogsList({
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
    onSearch,
    resetForm,
    handleOffline,
    handleSizeChange,
    handleCurrentChange,
    handleSortChange
  };
}
