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
import { transformI18n } from "@/plugins/i18n";
import { addDialog } from "@/components/ReDialog";
import { ElMessageBox } from "element-plus";
import { reactive, ref, onMounted, h } from "vue";
import type { FormItemProps } from "../utils/types";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import { cloneDeep, isAllEmpty, deviceDetection } from "@pureadmin/utils";
import { usePublicHooks } from "../../hooks";

const ROLE_HOME_PAGE_IN_USE = "ROLE_HOME_PAGE_IN_USE";

async function handleMenuOperationError(
  error: any,
  title: string,
  fallbackMessage: string,
) {
  let errorMessage = error?.message || fallbackMessage;
  if (error?.data?.reason !== ROLE_HOME_PAGE_IN_USE) {
    message(errorMessage, { type: "error" });
    return;
  }

  const assignments = error?.data?.assignments;
  if (Array.isArray(assignments) && assignments.length > 0) {
    const visibleAssignments = assignments
      .slice(0, 5)
      .map(
        (item) =>
          `“${transformI18n(item.pageTitle)}”（角色：${item.roleName}）`,
      )
      .join("、");
    const hiddenCount = assignments.length - 5;
    const suffix = hiddenCount > 0 ? `等 ${assignments.length} 项` : "";
    errorMessage = `${visibleAssignments}${suffix}已被设置为角色首页，请先在角色权限中取消首页设置`;
  }

  try {
    await ElMessageBox.alert(errorMessage, title, {
      type: "warning",
      confirmButtonText: "知道了",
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
        return text ? "菜单" : "primary";
      case 1:
        return text ? "按钮" : "info";
    }
  };

  const columns: TableColumnList = [
    {
      label: "菜单名称",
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
      label: "菜单类型",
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
      label: "路由路径",
      prop: "path",
    },
    {
      label: "组件路径",
      prop: "component",
      formatter: ({ path, component }) =>
        isAllEmpty(component) ? path : component,
    },
    {
      label: "权限标识",
      prop: "auths",
    },
    {
      label: "排序",
      prop: "rank",
      width: 100,
    },
    {
      label: "隐藏",
      prop: "showLink",
      formatter: ({ showLink }) => (showLink ? "否" : "是"),
      width: 100,
    },
    {
      label: "状态",
      prop: "status",
      width: 100,
      cellRenderer: (scope) => (
        <el-switch
          size={scope.props.size === "small" ? "small" : "default"}
          loading={switchLoadMap.value[scope.row.id]?.loading}
          modelValue={scope.row.status}
          activeValue={1}
          inactiveValue={0}
          active-text="启用"
          inactive-text="停用"
          style={switchStyle}
          onChange={(value: number) =>
            handleStatusChange(scope.row, scope.index, value)
          }
        />
      ),
    },
    {
      label: "操作",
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
    const { code, data } = await getMenuList(); // 这里是返回一维数组结构，前端自行处理成树结构，返回格式要求：唯一id加父节点parentId，parentId取父节点id
    if (code === 0) {
      const menuData = Array.isArray(data) ? data : [];
      flatMenuList.value = menuData;
      let newData = menuData;
      if (!isAllEmpty(form.title)) {
        newData = filterMenusWithAncestors(newData, form.title);
      }
      dataList.value = handleTree(newData);
    }

    setTimeout(() => {
      loading.value = false;
    }, 500);
  }

  function filterMenusWithAncestors(list, keyword: string) {
    const menuMap = new Map(list.map((item) => [item.id, item]));
    const includeIds = new Set<number>();
    for (const item of list) {
      if (!transformI18n(item.title).includes(keyword)) continue;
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
      treeList[i].title = transformI18n(treeList[i].title);
      treeList[i].children = formatHigherMenuOptions(
        treeList[i].children,
        currentId,
      );
      newTreeList.push(treeList[i]);
    }
    return newTreeList;
  }

  function openDialog(title = "新增", row?: FormItemProps) {
    let submitting = false;
    addDialog({
      title: `${title}菜单`,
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
          if (title === "新增") {
            const result = await createMenu(payload);
            if (result.code !== 0) {
              await handleMenuOperationError(result, "创建失败", "创建失败");
              return;
            }
            message(`已新增菜单 ${transformI18n(payload.title)}`, {
              type: "success",
            });
          } else {
            const result = await updateMenu({ id: row?.id, ...payload });
            if (result.code !== 0) {
              await handleMenuOperationError(
                result,
                payload.status === 0 ? "无法停用菜单" : "修改失败",
                "修改失败",
              );
              return;
            }
            message(`已修改菜单 ${transformI18n(payload.title)}`, {
              type: "success",
            });
          }
          done();
          onSearch();
        } catch (error) {
          await handleMenuOperationError(
            error,
            title === "新增"
              ? "创建失败"
              : curData.status === 0
                ? "无法停用菜单"
                : "修改失败",
            title === "新增" ? "创建失败" : "修改失败",
          );
        } finally {
          submitting = false;
        }
      },
    });
  }

  async function handleDelete(row) {
    try {
      const result = await deleteMenu({ id: row.id });
      if (result.code !== 0) {
        await handleMenuOperationError(result, "无法删除菜单", "删除失败");
        return;
      }
      message(`已删除菜单 ${transformI18n(row.title)}`, { type: "success" });
      onSearch();
    } catch (error) {
      await handleMenuOperationError(error, "无法删除菜单", "删除失败");
    }
  }

  async function handleStatusChange(row, index, value: number) {
    const oldStatus = row.status;
    const newStatus = Number(value);
    switchLoadMap.value[row.id] = { loading: true };
    try {
      const result = await updateMenu({ id: row.id, status: newStatus });
      if (result.code !== 0) {
        await handleMenuOperationError(
          result,
          newStatus === 0 ? "无法停用菜单" : "操作失败",
          "操作失败",
        );
        return;
      }
      row.status = newStatus;
      message(newStatus === 1 ? "已启用" : "已停用", { type: "success" });
    } catch (error) {
      row.status = oldStatus;
      await handleMenuOperationError(
        error,
        newStatus === 0 ? "无法停用菜单" : "操作失败",
        "操作失败",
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
