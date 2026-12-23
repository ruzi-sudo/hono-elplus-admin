import dayjs from "dayjs";
import editForm from "../form.vue";
import { useI18n } from "vue-i18n";
import { handleTree } from "@/utils/tree";
import { message } from "@/utils/message";
import { ElMessageBox } from "element-plus";
import { usePublicHooks } from "../../hooks";
import { hasPerms } from "@/utils/auth";
import { useUserStoreHook } from "@/store/modules/user";
import { $t, transformI18n } from "@/plugins/i18n";
import { addDialog, closeAllDialog } from "@/components/ReDialog";
import type { FormItemProps } from "../utils/types";
import type { PaginationProps } from "@pureadmin/table";
import { getKeyList, deviceDetection } from "@pureadmin/utils";
import {
  type RoleMenuItem,
  getRoleList,
  getRoleMenu,
  getRoleMenuIds,
  createRole,
  updateRole,
  deleteRole,
  saveRoleMenu,
} from "@/api/system";
import {
  type Ref,
  computed,
  reactive,
  ref,
  nextTick,
  onMounted,
  h,
  toRaw,
  watch,
} from "vue";

export function useRole(treeRef: Ref) {
  const { t } = useI18n();
  const userStore = useUserStoreHook();
  const canEditRoles = computed(() => hasPerms("system-role:edit"));
  const isAdmin = computed(() => userStore.roles.includes("admin"));

  function isRoleLockedForActor(row?: { code?: string } | null) {
    if (!row?.code) return true;
    if (row.code === "admin" || row.code === "common") return true;
    if (!isAdmin.value && userStore.roles.includes(row.code)) return true;
    return false;
  }

  function canInspectRoleMenu(row?: { code?: string } | null) {
    if (!row?.code) return false;
    if (isAdmin.value) return true;
    if (row.code === "admin" || row.code === "common") return false;
    if (userStore.roles.includes(row.code)) return false;
    return true;
  }
  const form = reactive({
    name: "",
    code: "",
    status: "",
  });
  const curRow = ref();
  const formRef = ref();
  const dataList = ref([]);
  const treeIds = ref<number[]>([]);
  const assignableTreeIds = ref<number[]>([]);
  const treeData = ref([]);
  const menuPages = ref<RoleMenuItem[]>([]);
  const checkedMenuIds = ref<number[]>([]);
  const homePageId = ref<number | null>(null);
  const isShow = ref(false);
  const menuLoading = ref(false);
  const menuReady = ref(false);
  const menuSaving = ref(false);
  const menuError = ref("");
  const menuTab = ref("menu");
  const loading = ref(true);
  const isLinkage = ref(false);
  const treeSearchValue = ref();
  const switchLoadMap = ref({});
  const isExpandAll = ref(false);
  const homePageOptions = computed(() =>
    menuPages.value.filter((item) => checkedMenuIds.value.includes(item.id)),
  );
  const { switchStyle } = usePublicHooks();
  const treeProps = {
    value: "id",
    label: "title",
    children: "children",
    disabled: "disabled",
  };
  const pagination = reactive<PaginationProps>({
    total: 0,
    pageSize: 10,
    currentPage: 1,
    background: true,
  });
  const sortState = reactive<{
    sortBy?: "createdAt";
    sortOrder?: "asc" | "desc";
  }>({});
  const columns: TableColumnList = [
    {
      label: $t("systemRole.roleId"),
      prop: "id",
    },
    {
      label: $t("systemRole.roleName"),
      prop: "name",
    },
    {
      label: $t("systemRole.roleCode"),
      prop: "code",
    },
    {
      label: $t("common.status"),
      cellRenderer: (scope) =>
        canEditRoles.value ? (
          <el-switch
            size={scope.props.size === "small" ? "small" : "default"}
            loading={switchLoadMap.value[scope.index]?.loading}
            v-model={scope.row.status}
            active-value={1}
            inactive-value={0}
            active-text={t("common.statusEnabled")}
            inactive-text={t("common.statusDisabled")}
            inline-prompt
            disabled={isRoleLockedForActor(scope.row)}
            style={switchStyle.value}
            onChange={() => onChange(scope as any)}
          />
        ) : (
          <el-tag
            type={scope.row.status === 1 ? "success" : "info"}
            size="small"
          >
            {scope.row.status === 1
              ? t("common.statusEnabled")
              : t("common.statusDisabled")}
          </el-tag>
        ),
      minWidth: 90,
    },
    {
      label: $t("common.remark"),
      prop: "remark",
      minWidth: 160,
    },
    {
      label: $t("common.createdAt"),
      prop: "createdAt",
      minWidth: 160,
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ createdAt }) =>
        dayjs(createdAt).format("YYYY-MM-DD HH:mm:ss"),
    },
    {
      label: $t("common.operation"),
      fixed: "right",
      width: 210,
      slot: "operation",
    },
  ];

  async function onChange({ row, index }) {
    try {
      await ElMessageBox.confirm(
        t("systemRole.confirmToggleStatus", {
          action: row.status === 0 ? t("common.disabled") : t("common.enabled"),
          name: row.name,
        }),
        t("common.systemTip"),
        {
          confirmButtonText: t("common.confirm"),
          cancelButtonText: t("common.cancel"),
          type: "warning",
          draggable: true,
        },
      );
    } catch {
      row.status === 0 ? (row.status = 1) : (row.status = 0);
      return;
    }
    switchLoadMap.value[index] = {
      ...switchLoadMap.value[index],
      loading: true,
    };
    try {
      await updateRole({
        id: row.id,
        status: row.status,
      });
      message(
        t("systemRole.statusUpdated", {
          action: row.status === 0 ? t("common.disabled") : t("common.enabled"),
          name: row.name,
        }),
        {
          type: "success",
        },
      );
    } catch (error: any) {
      row.status === 0 ? (row.status = 1) : (row.status = 0);
      message(error?.message || t("systemRole.statusUpdateFailed"), {
        type: "error",
      });
    } finally {
      switchLoadMap.value[index] = {
        ...switchLoadMap.value[index],
        loading: false,
      };
    }
  }

  async function handleDelete(row) {
    try {
      await deleteRole({ id: row.id });
      message(t("systemRole.deletedRole", { name: row.name }), {
        type: "success",
      });
      onSearch();
    } catch (error: any) {
      message(error?.message || t("common.deleteFailed"), { type: "error" });
    }
  }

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

  async function onSearch() {
    loading.value = true;
    try {
      const sort =
        sortState.sortBy && sortState.sortOrder
          ? `${sortState.sortBy},${sortState.sortOrder}`
          : undefined;
      const { data, pagination: pageInfo } = await getRoleList({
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
      message(error?.message || t("systemRole.queryFailed"), { type: "error" });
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

  function openDialog(mode: "add" | "edit" = "add", row?: FormItemProps) {
    const isAdd = mode === "add";
    closeAllDialog();
    addDialog({
      title: isAdd
        ? t("systemRole.dialogAddTitle")
        : t("systemRole.dialogEditTitle"),
      props: {
        formInline: {
          id: row?.id ?? null,
          name: row?.name ?? "",
          code: row?.code ?? "",
          remark: row?.remark ?? "",
        },
      },
      width: "40%",
      draggable: true,
      fullscreen: deviceDetection(),
      fullscreenIcon: true,
      closeOnClickModal: false,
      contentRenderer: () => h(editForm, { ref: formRef, formInline: null }),
      beforeSure: async (done, { options }) => {
        const FormRef = formRef.value.getRef();
        const curData = options.props.formInline as FormItemProps;
        FormRef.validate(async (valid) => {
          if (valid) {
            try {
              if (isAdd) {
                await createRole({
                  name: curData.name,
                  code: curData.code,
                  remark: curData.remark,
                });
                message(t("systemRole.createdRole", { name: curData.name }), {
                  type: "success",
                });
              } else {
                await updateRole({
                  id: curData.id,
                  name: curData.name,
                  code: curData.code,
                  remark: curData.remark,
                });
                message(t("systemRole.updatedRole", { name: curData.name }), {
                  type: "success",
                });
              }
              done();
              onSearch();
            } catch (error: any) {
              message(
                error?.message ||
                  (isAdd ? t("common.createFailed") : t("common.updateFailed")),
                { type: "error" },
              );
            }
          }
        });
      },
    });
  }

  let permissionRequest = 0;
  let pendingSave: Promise<unknown> | undefined;

  function isReachableHomeOption(
    item: RoleMenuItem,
    byId: Map<number, RoleMenuItem>,
  ): boolean {
    if (
      item.menuType !== 0 ||
      item.status !== 1 ||
      item.showLink === false ||
      !item.path ||
      !item.path.startsWith("/") ||
      item.path.startsWith("//") ||
      item.path === "/" ||
      !item.component?.trim()
    ) {
      return false;
    }

    const visited = new Set<number>([item.id]);
    let cursor = item;
    while (cursor.parentId) {
      if (visited.has(cursor.parentId)) return false;
      const parent = byId.get(cursor.parentId);
      if (!parent) return false;
      if (parent.status !== 1 || parent.menuType === 1) return false;
      if (parent.path !== "/" && parent.showLink === false) return false;
      visited.add(parent.id);
      cursor = parent;
    }
    return true;
  }

  function permissionError(error: unknown, fallback: string) {
    return error &&
      typeof error === "object" &&
      "message" in error &&
      typeof error.message === "string" &&
      error.message
      ? error.message
      : fallback;
  }

  async function loadMenuCatalog() {
    const { data } = await getRoleMenu();
    if (!Array.isArray(data)) {
      throw new Error(t("systemRole.menuCatalogLoadFailed"));
    }
    const decorated = data.map((item: RoleMenuItem) => ({
      ...item,
      disabled: item.assignable === false,
    }));
    treeIds.value = getKeyList(decorated, "id");
    assignableTreeIds.value = decorated
      .filter((item) => !item.disabled)
      .map((item) => item.id);
    treeData.value = handleTree(decorated);
    const byId = new Map(data.map((item: RoleMenuItem) => [item.id, item]));
    menuPages.value = data.filter(
      (item: RoleMenuItem) =>
        item.assignable !== false && isReachableHomeOption(item, byId),
    );
  }

  async function handleMenu(row?: { id?: number; name?: string } | null) {
    const requestId = ++permissionRequest;
    const id = row?.id;
    menuReady.value = false;
    menuError.value = "";
    menuLoading.value = Boolean(id);
    curRow.value = id ? row : null;
    isShow.value = Boolean(id);
    checkedMenuIds.value = [];
    homePageId.value = null;
    menuTab.value = "menu";
    treeSearchValue.value = "";
    isExpandAll.value = false;
    isLinkage.value = false;
    treeRef.value?.setCheckedKeys([]);
    if (!id) return;
    try {
      // Don't reload a role from before a pending write has settled.
      if (pendingSave) await pendingSave.catch(() => undefined);
      if (requestId !== permissionRequest) return;
      const [{ data }] = await Promise.all([
        getRoleMenuIds({ id }),
        loadMenuCatalog(),
      ]);
      if (requestId !== permissionRequest) return;
      if (!Array.isArray(data?.menuIds)) {
        throw new Error(t("systemRole.menuPermLoadFailed"));
      }
      await nextTick();
      if (requestId !== permissionRequest) return;
      const tree = treeRef.value;
      if (!tree) throw new Error(t("systemRole.menuTreeLoadFailed"));
      tree.filter("");
      tree.setCheckedKeys(data.menuIds);
      checkedMenuIds.value = data.menuIds;
      homePageId.value = data.homePageId;
      menuReady.value = true;
    } catch (error) {
      if (requestId === permissionRequest) {
        menuError.value = permissionError(
          error,
          t("systemRole.menuPermLoadFailed"),
        );
      }
    } finally {
      if (requestId === permissionRequest) menuLoading.value = false;
    }
  }
  function handleTreeCheck(_node, { checkedKeys }) {
    if (!menuReady.value || menuSaving.value) return;
    checkedMenuIds.value = checkedKeys as number[];
    if (
      homePageId.value !== null &&
      !checkedMenuIds.value.includes(homePageId.value)
    ) {
      homePageId.value = null;
    }
  }

  /** 高亮当前权限选中行 */
  function rowStyle({ row: { id } }) {
    return {
      cursor: "pointer",
      background: id === curRow.value?.id ? "var(--el-fill-color-light)" : "",
    };
  }

  async function handleSave() {
    const row = curRow.value;
    if (!row?.id || !menuReady.value || menuSaving.value) return;
    const requestId = permissionRequest;
    menuSaving.value = true;
    try {
      const request = saveRoleMenu({
        id: row.id,
        menuIds: [...checkedMenuIds.value],
        homePageId: homePageId.value ?? null,
      });
      pendingSave = request;
      await request;
      if (requestId !== permissionRequest) return;
      message(t("systemRole.menuPermSaveSuccess", { name: row.name }), {
        type: "success",
      });
    } catch (error) {
      if (requestId === permissionRequest) {
        message(permissionError(error, t("systemRole.menuPermSaveFailed")), {
          type: "error",
        });
      }
    } finally {
      pendingSave = undefined;
      menuSaving.value = false;
    }
  }

  const onQueryChanged = (query: string) => {
    treeRef.value?.filter(query);
  };

  const filterMethod = (query: string, node) => {
    return transformI18n(node.title)!
      .toLowerCase()
      .includes(query.trim().toLowerCase());
  };

  onMounted(onSearch);

  watch(isExpandAll, (val) => {
    treeRef.value?.setExpandedKeys(val ? treeIds.value : []);
  });

  const isSelectAll = computed({
    get: () =>
      assignableTreeIds.value.length > 0 &&
      assignableTreeIds.value.every((id) => checkedMenuIds.value.includes(id)),
    set: (val: boolean) => {
      if (!menuReady.value || menuSaving.value) return;
      const assignableSet = new Set(assignableTreeIds.value);
      const lockedChecked = checkedMenuIds.value.filter(
        (id) => !assignableSet.has(id),
      );
      const checkedKeys = val
        ? [...new Set([...lockedChecked, ...assignableTreeIds.value])]
        : lockedChecked;
      treeRef.value?.setCheckedKeys(checkedKeys);
      checkedMenuIds.value = checkedKeys;
      if (
        !val &&
        homePageId.value !== null &&
        assignableSet.has(homePageId.value)
      ) {
        homePageId.value = null;
      }
    },
  });

  return {
    form,
    isShow,
    curRow,
    loading,
    columns,
    rowStyle,
    dataList,
    treeData,
    treeProps,
    homePageId,
    homePageOptions,
    menuLoading,
    menuReady,
    menuSaving,
    menuError,
    menuTab,
    isLinkage,
    pagination,
    isExpandAll,
    isSelectAll,
    treeSearchValue,
    onSearch,
    resetForm,
    openDialog,
    handleMenu,
    handleTreeCheck,
    handleSave,
    handleDelete,
    isRoleLockedForActor,
    canInspectRoleMenu,
    filterMethod,
    transformI18n,
    onQueryChanged,
    handleSizeChange,
    handleCurrentChange,
    handleSortChange,
  };
}
