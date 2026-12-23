import editForm from "../form.vue";
import { handleTree } from "@/utils/tree";
import { message } from "@/utils/message";
import {
  type CreateMenuRequest,
  getMenuList,
  createMenu,
  updateMenu,
  deleteMenu,
} from "@/api/system";
import { $t, transformI18n } from "@/plugins/i18n";
import { addDialog } from "@/components/ReDialog";
import { ElMessageBox } from "element-plus";
import { computed, reactive, ref, onMounted, h } from "vue";
import { useI18n } from "vue-i18n";
import type { FormItemProps } from "../utils/types";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import { cloneDeep, isAllEmpty, deviceDetection } from "@pureadmin/utils";
import { useUserStoreHook } from "@/store/modules/user";
import { hasPerms } from "@/utils/auth";
import { usePublicHooks } from "../../hooks";

async function handleMenuOperationError(
  error: any,
  title: string,
  fallbackMessage: string,
) {
  let errorMessage = error?.message || fallbackMessage;
  const isRoleHomePageConflict =
    error?.code === 409 &&
    typeof errorMessage === "string" &&
    errorMessage.includes("role home page");
  if (!isRoleHomePageConflict) {
    message(errorMessage, { type: "error" });
    return;
  }

  errorMessage = errorMessage.replace(
    /"(menus\.[^"]+)"/g,
    (_, key) => `"${transformI18n(key)}"`,
  );

  try {
    await ElMessageBox.alert(errorMessage, title, {
      type: "warning",
      confirmButtonText: transformI18n($t("common.gotIt")),
      showClose: false,
      closeOnClickModal: false,
      closeOnPressEscape: false,
    });
  } catch {
    // Alert is informational; closing it does not change menu state.
  }
}

function buildMenuPayload(curData: FormItemProps): CreateMenuRequest {
  const menuType = Number(curData.menuType ?? 0);
  const parentId = Number(curData.parentId) || 0;
  const title = curData.title?.trim() ?? "";
  const rank = curData.rank ?? 99;
  const status = curData.status ?? 1;

  if (menuType === 1) {
    return {
      parentId,
      menuType,
      title,
      rank,
      auths: curData.auths?.trim() ?? "",
      status,
    };
  }

  return {
    parentId,
    menuType,
    title,
    name: curData.name?.trim() ?? "",
    path: curData.path?.trim() ?? "",
    component: curData.component?.trim() ?? "",
    rank,
    redirect: curData.redirect?.trim() ?? "",
    icon: curData.icon?.trim() ?? "",
    extraIcon: curData.extraIcon?.trim() ?? "",
    enterTransition: curData.enterTransition?.trim() ?? "",
    leaveTransition: curData.leaveTransition?.trim() ?? "",
    activePath: curData.activePath?.trim() ?? "",
    auths: curData.auths?.trim() ?? "",
    keepAlive: curData.keepAlive ? 1 : 0,
    hiddenTag: curData.hiddenTag ? 1 : 0,
    fixedTag: curData.fixedTag ? 1 : 0,
    showLink: curData.showLink ? 1 : 0,
    showParent: curData.showParent ? 1 : 0,
    status,
  };
}

export function useMenu() {
  const { t } = useI18n();
  const canEditMenus = computed(
    () =>
      useUserStoreHook().roles.includes("admin") &&
      hasPerms("system-menu:edit"),
  );
  const form = reactive({
    title: "",
  });

  const formRef = ref();
  const dataList = ref<any[]>([]);
  const flatMenuList = ref<any[]>([]);
  const loading = ref(true);
  const switchLoadMap = ref<Record<number, { loading: boolean }>>({});
  const { switchStyle } = usePublicHooks();

  const getMenuType = (type, text = false) => {
    switch (type) {
      case 0:
        return text ? t("systemMenu.typeMenu") : "primary";
      case 1:
        return text ? t("systemMenu.typeButton") : "info";
    }
  };

  const columns: TableColumnList = [
    {
      label: $t("systemMenu.menuName"),
      prop: "title",
      align: "left",
      cellRenderer: ({ row }) => (
        <>
          <span class="inline-block mr-1">
            {h(useRenderIcon(row.icon), {
              style: { paddingTop: "1px" },
            })}
          </span>
          <span>{transformI18n(row.title)}</span>
        </>
      ),
    },
    {
      label: $t("systemMenu.menuType"),
      prop: "menuType",
      width: 100,
      cellRenderer: ({ row, props }) => (
        <el-tag
          size={props.size}
          type={getMenuType(row.menuType) as any}
          effect="plain"
        >
          {getMenuType(row.menuType, true)}
        </el-tag>
      ),
    },
    {
      label: $t("systemMenu.routePath"),
      prop: "path",
    },
    {
      label: $t("systemMenu.componentPath"),
      prop: "component",
      formatter: ({ path, component }) =>
        isAllEmpty(component) ? path : component,
    },
    {
      label: $t("systemMenu.auths"),
      prop: "auths",
    },
    {
      label: $t("common.sort"),
      prop: "rank",
      width: 100,
    },
    {
      label: $t("systemMenu.hidden"),
      prop: "showLink",
      formatter: ({ showLink }) =>
        showLink ? t("common.no") : t("common.yes"),
      width: 100,
    },
    {
      label: $t("common.status"),
      prop: "status",
      width: 100,
      cellRenderer: (scope) =>
        canEditMenus.value ? (
          <el-switch
            size={scope.props.size === "small" ? "small" : "default"}
            loading={switchLoadMap.value[scope.row.id]?.loading}
            modelValue={scope.row.status}
            activeValue={1}
            inactiveValue={0}
            active-text={t("common.enabled")}
            inactive-text={t("common.disabled")}
            style={switchStyle}
            onChange={(value: number) =>
              handleStatusChange(scope.row, scope.index, value)
            }
          />
        ) : (
          <el-tag
            type={scope.row.status === 1 ? "success" : "info"}
            size="small"
          >
            {scope.row.status === 1
              ? t("common.enabled")
              : t("common.disabled")}
          </el-tag>
        ),
    },
    {
      label: $t("common.operation"),
      fixed: "right",
      width: 210,
      slot: "operation",
    },
  ];

  function resetForm(formEl) {
    if (!formEl) return;
    formEl.resetFields();
    onSearch();
  }

  async function onSearch() {
    loading.value = true;
    try {
      const { data } = await getMenuList(); // 这里是返回一维数组结构，前端自行处理成树结构，返回格式要求：唯一id加父节点parentId，parentId取父节点id
      const menuData = Array.isArray(data) ? data : [];
      flatMenuList.value = menuData;
      let newData = menuData;
      if (!isAllEmpty(form.title)) {
        newData = filterMenusWithAncestors(newData, form.title);
      }
      dataList.value = handleTree(newData);
    } catch (error: any) {
      message(error?.message || t("systemMenu.queryFailed"), { type: "error" });
    } finally {
      setTimeout(() => {
        loading.value = false;
      }, 500);
    }
  }

  function filterMenusWithAncestors(list, keyword: string) {
    const normalizedKeyword = keyword.trim().toLowerCase();
    const menuMap = new Map(list.map((item) => [item.id, item]));
    const includeIds = new Set<number>();
    for (const item of list) {
      if (
        !transformI18n(item.title).toLowerCase().includes(normalizedKeyword)
      ) {
        continue;
      }
      let current = item;
      while (current) {
        includeIds.add(current.id);
        current = menuMap.get(current.parentId);
      }
    }
    return list.filter((item) => includeIds.has(item.id));
  }

  function formatHigherMenuOptions(treeList, currentId?: number) {
    if (!treeList || !treeList.length) return;
    const newTreeList = [];
    for (let i = 0; i < treeList.length; i++) {
      if (treeList[i].menuType === 1 || treeList[i].id === currentId) continue;
      treeList[i].children = formatHigherMenuOptions(
        treeList[i].children,
        currentId,
      );
      newTreeList.push(treeList[i]);
    }
    return newTreeList;
  }

  function openDialog(mode: "add" | "edit" = "add", row?: FormItemProps) {
    let submitting = false;
    addDialog({
      title:
        mode === "add"
          ? t("systemMenu.dialogAddTitle")
          : t("systemMenu.dialogEditTitle"),
      props: {
        formInline: {
          id: row?.id ?? null,
          menuType: row?.menuType ?? 0,
          higherMenuOptions: formatHigherMenuOptions(
            handleTree(cloneDeep(flatMenuList.value)),
            row?.id,
          ),
          parentId: row?.parentId ?? 0,
          title: row?.title ?? "",
          name: row?.name ?? "",
          path: row?.path ?? "",
          component: row?.component ?? "",
          rank: row?.rank ?? 99,
          redirect: row?.redirect ?? "",
          icon: row?.icon ?? "",
          extraIcon: row?.extraIcon ?? "",
          enterTransition: row?.enterTransition ?? "",
          leaveTransition: row?.leaveTransition ?? "",
          activePath: row?.activePath ?? "",
          auths: row?.auths ?? "",
          keepAlive: row?.keepAlive ?? false,
          hiddenTag: row?.hiddenTag ?? false,
          fixedTag: row?.fixedTag ?? false,
          showLink: row?.showLink ?? true,
          showParent: row?.showParent ?? false,
          status: row?.status ?? 1,
        },
      },
      width: "45%",
      draggable: true,
      fullscreen: deviceDetection(),
      fullscreenIcon: true,
      closeOnClickModal: false,
      contentRenderer: () => h(editForm, { ref: formRef, formInline: null }),
      beforeSure: async (done, { options }) => {
        if (submitting) return;
        const FormRef = formRef.value.getRef();
        const curData = options.props.formInline as FormItemProps;
        const valid = await FormRef.validate().catch(() => false);
        if (!valid) return;

        submitting = true;
        try {
          const payload = buildMenuPayload(curData);
          if (mode === "add") {
            await createMenu(payload);
            message(
              t("systemMenu.createdMenu", {
                title: transformI18n(payload.title),
              }),
              {
                type: "success",
              },
            );
          } else {
            await updateMenu({ id: row?.id, ...payload });
            message(
              t("systemMenu.updatedMenu", {
                title: transformI18n(payload.title),
              }),
              {
                type: "success",
              },
            );
          }
          done();
          onSearch();
        } catch (error) {
          await handleMenuOperationError(
            error,
            mode === "add"
              ? t("common.createFailed")
              : curData.status === 0
                ? t("systemMenu.cannotDisableTitle")
                : t("common.updateFailed"),
            mode === "add"
              ? t("common.createFailed")
              : t("common.updateFailed"),
          );
        } finally {
          submitting = false;
        }
      },
    });
  }

  async function handleDelete(row) {
    try {
      await deleteMenu({ id: row.id });
      message(
        t("systemMenu.deletedMenu", { title: transformI18n(row.title) }),
        { type: "success" },
      );
      onSearch();
    } catch (error) {
      await handleMenuOperationError(
        error,
        t("systemMenu.cannotDeleteTitle"),
        t("common.deleteFailed"),
      );
    }
  }

  async function handleStatusChange(row, index, value: number) {
    const oldStatus = row.status;
    const newStatus = Number(value);
    switchLoadMap.value[row.id] = { loading: true };
    try {
      await updateMenu({ id: row.id, status: newStatus });
      row.status = newStatus;
      message(
        newStatus === 1
          ? t("common.statusEnabled")
          : t("common.statusDisabled"),
        { type: "success" },
      );
    } catch (error) {
      row.status = oldStatus;
      await handleMenuOperationError(
        error,
        newStatus === 0
          ? t("systemMenu.cannotDisableTitle")
          : t("common.operationFailed"),
        t("common.operationFailed"),
      );
    } finally {
      switchLoadMap.value[row.id] = { loading: false };
    }
  }

  onMounted(() => {
    onSearch();
  });

  return {
    form,
    loading,
    columns,
    dataList,
    /** 搜索 */
    onSearch,
    /** 重置 */
    resetForm,
    /** 新增、修改菜单 */
    openDialog,
    /** 删除菜单 */
    handleDelete,
  };
}
