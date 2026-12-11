import dayjs from "dayjs";
import { statusFilter } from "../../request-payload";
import editForm from "../form.vue";
import { handleTree } from "@/utils/tree";
import { message } from "@/utils/message";
import { ElMessageBox } from "element-plus";
import { usePublicHooks } from "../../hooks";
import { i18n, transformI18n } from "@/plugins/i18n";
const t = i18n.global.t;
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
  saveRoleMenu
} from "@/api/system";
import { type Ref, computed, reactive, ref, nextTick, onMounted, h, toRaw, watch } from "vue";

/** 判断菜单及其祖先是否允许作为角色首页。 */
function isReachableHomeOption(item: RoleMenuItem, byId: Map<number, RoleMenuItem>): boolean {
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

/** 提取非空异常消息，否则返回权限操作的回退文案。 */
function permissionError(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "msg" in error && typeof error.msg === "string")
    return error.msg;
  return error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string" &&
    error.message
    ? error.message
    : fallback;
}

/** 按国际化菜单标题过滤权限树节点。 */
const filterMethod = (query: string, node) => {
  return transformI18n(node.title)!.includes(query);
};

export function useRole(treeRef: Ref) {
  const form = reactive({
    name: "",
    code: "",
    status: ""
  });
  const curRow = ref();
  const formRef = ref();
  const dataList = ref([]);
  const treeIds = ref([]);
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
    menuPages.value.filter(item => checkedMenuIds.value.includes(item.id))
  );
  const { switchStyle } = usePublicHooks();
  const treeProps = {
    value: "id",
    label: "title",
    children: "children"
  };
  const pagination = reactive<PaginationProps>({
    total: 0,
    pageSize: 10,
    currentPage: 1,
    background: true
  });
  const sortState = reactive<{ sortBy?: "createTime"; sortOrder?: "asc" | "desc" }>({});
  const columns = computed<TableColumnList>(() => [
    {
      label: t("system.role.id"),
      prop: "id"
    },
    {
      label: t("system.role.name"),
      prop: "name"
    },
    {
      label: t("system.role.code"),
      prop: "code"
    },
    {
      label: t("system.common.status"),
      cellRenderer: scope => (
        <el-switch
          size={scope.props.size === "small" ? "small" : "default"}
          loading={switchLoadMap.value[scope.index]?.loading}
          v-model={scope.row.status}
          active-value={1}
          inactive-value={0}
          active-text={t("system.common.enabled")}
          inactive-text={t("system.common.disabled")}
          inline-prompt
          style={switchStyle.value}
          onChange={() => onChange(scope as any)}
        />
      ),
      minWidth: 90
    },
    {
      label: t("system.common.remark"),
      prop: "remark",
      minWidth: 160
    },
    {
      label: t("system.common.createdAt"),
      prop: "createTime",
      minWidth: 160,
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ createTime }) => dayjs(createTime).format("YYYY-MM-DD HH:mm:ss")
    },
    {
      label: t("system.common.actions"),
      fixed: "right",
      width: 210,
      slot: "operation"
    }
  ]);
  // const buttonClass = computed(() => {
  //   return [
  //     "h-5!",
  //     "reset-margin",
  //     "text-gray-500!",
  //     "dark:text-white!",
  //     "dark:hover:text-primary!"
  //   ];
  // });

  async function onChange({ row, index }) {
    try {
      await ElMessageBox.confirm(
        t("system.role.confirmStatus", {
          action: t(row.status === 0 ? "system.common.disable" : "system.common.enable"),
          name: row.name
        }),
        t("system.common.notice"),
        {
          confirmButtonText: t("system.common.confirm"),
          cancelButtonText: t("system.common.cancel"),
          type: "warning",
          draggable: true
        }
      );
    } catch {
      row.status === 0 ? (row.status = 1) : (row.status = 0);
      return;
    }
    switchLoadMap.value[index] = {
      ...switchLoadMap.value[index],
      loading: true
    };
    const { code } = await updateRole({ id: row.id, status: row.status });
    switchLoadMap.value[index] = {
      ...switchLoadMap.value[index],
      loading: false
    };
    if (code === 0) {
      message(t("system.role.statusUpdated", { name: row.name }), {
        type: "success"
      });
    } else {
      row.status === 0 ? (row.status = 1) : (row.status = 0);
    }
  }

  async function handleDelete(row) {
    const { code, msg } = await deleteRole({ id: row.id });
    if (code === 0) {
      message(t("system.role.deleted", { name: row.name }), { type: "success" });
      onSearch();
    } else {
      message(msg || t("system.common.deleteFailed"), { type: "error" });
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
      order === "ascending" ? "asc" : order === "descending" ? "desc" : undefined;
    pagination.currentPage = 1;
    onSearch();
  }

  async function onSearch() {
    loading.value = true;
    const { code, data } = await getRoleList({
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

  function openDialog(title = "add", row?: FormItemProps) {
    closeAllDialog();
    addDialog({
      get title() {
        return t(title === "add" ? "system.role.add" : "system.role.edit");
      },
      props: {
        formInline: {
          id: row?.id ?? null,
          name: row?.name ?? "",
          code: row?.code ?? "",
          remark: row?.remark ?? ""
        }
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
        FormRef.validate(async valid => {
          if (valid) {
            if (title === "add") {
              const { code, msg } = await createRole(curData);
              if (code !== 0) {
                message(msg || t("system.common.createFailed"), { type: "error" });
                return;
              }
              message(t("system.role.created", { name: curData.name }), { type: "success" });
            } else {
              const { code, msg } = await updateRole({
                id: curData.id,
                ...curData
              });
              if (code !== 0) {
                message(msg || t("system.common.updateFailed"), { type: "error" });
                return;
              }
              message(t("system.role.updated", { name: curData.name }), { type: "success" });
            }
            done();
            onSearch();
          }
        });
      }
    });
  }

  let permissionRequest = 0;
  let pendingSave: Promise<unknown> | undefined;

  async function loadMenuCatalog() {
    const { code, data, msg } = await getRoleMenu();
    if (code !== 0 || !Array.isArray(data)) {
      throw new Error(msg || t("system.role.catalogLoadFailed"));
    }
    treeIds.value = getKeyList(data, "id");
    treeData.value = handleTree(data);
    const byId = new Map(data.map((item: RoleMenuItem) => [item.id, item]));
    menuPages.value = data.filter((item: RoleMenuItem) => isReachableHomeOption(item, byId));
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
      const [{ code, data, msg }] = await Promise.all([getRoleMenuIds({ id }), loadMenuCatalog()]);
      if (requestId !== permissionRequest) return;
      if (code !== 0 || !Array.isArray(data?.menuIds)) {
        throw new Error(msg || t("system.role.permissionsLoadFailed"));
      }
      await nextTick();
      if (requestId !== permissionRequest) return;
      const tree = treeRef.value;
      if (!tree) throw new Error(t("system.role.treeLoadFailed"));
      tree.filter("");
      tree.setCheckedKeys(data.menuIds);
      checkedMenuIds.value = data.menuIds;
      homePageId.value = data.homePageId;
      menuReady.value = true;
    } catch (error) {
      if (requestId === permissionRequest) {
        menuError.value = permissionError(error, t("system.role.permissionsLoadFailed"));
      }
    } finally {
      if (requestId === permissionRequest) menuLoading.value = false;
    }
  }
  function handleTreeCheck(_node, { checkedKeys }) {
    if (!menuReady.value || menuSaving.value) return;
    checkedMenuIds.value = checkedKeys as number[];
    if (homePageId.value !== null && !checkedMenuIds.value.includes(homePageId.value)) {
      homePageId.value = null;
    }
  }

  /** 高亮当前权限选中行 */
  function rowStyle({ row: { id } }) {
    return {
      cursor: "pointer",
      background: id === curRow.value?.id ? "var(--el-fill-color-light)" : ""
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
        homePageId: homePageId.value ?? null
      });
      pendingSave = request;
      const { code, msg } = await request;
      if (requestId !== permissionRequest) return;
      if (code !== 0) throw new Error(msg || t("system.role.permissionsSaveFailed"));
      message(t("system.role.permissionsSaved", { name: row.name }), { type: "success" });
    } catch (error) {
      if (requestId === permissionRequest) {
        message(permissionError(error, t("system.role.permissionsSaveFailed")), { type: "error" });
      }
    } finally {
      pendingSave = undefined;
      menuSaving.value = false;
    }
  }

  /** 数据权限 可自行开发 */
  // function handleDatabase() {}

  const onQueryChanged = (query: string) => {
    treeRef.value?.filter(query);
  };

  onMounted(onSearch);

  watch(isExpandAll, val => {
    treeRef.value?.setExpandedKeys(val ? treeIds.value : []);
  });

  const isSelectAll = computed({
    get: () =>
      treeIds.value.length > 0 && treeIds.value.every(id => checkedMenuIds.value.includes(id)),
    set: (val: boolean) => {
      if (!menuReady.value || menuSaving.value) return;
      const checkedKeys = val ? treeIds.value : [];
      treeRef.value?.setCheckedKeys(checkedKeys);
      checkedMenuIds.value = checkedKeys;
      if (!val) homePageId.value = null;
    }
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
    // buttonClass,
    onSearch,
    resetForm,
    openDialog,
    handleMenu,
    handleTreeCheck,
    handleSave,
    handleDelete,
    filterMethod,
    transformI18n,
    onQueryChanged,
    // handleDatabase,
    handleSizeChange,
    handleCurrentChange,
    handleSortChange
  };
}
