import editForm from "../form.vue";
import { menuPayload } from "./payload";
import { handleTree } from "@/utils/tree";
import { message } from "@/utils/message";
import { getMenuList, createMenu, updateMenu, deleteMenu } from "@/api/system";
import { i18n, transformI18n } from "@/plugins/i18n";
const t = i18n.global.t;
import { addDialog } from "@/components/ReDialog";
import { ElMessageBox } from "element-plus";
import { computed, reactive, ref, onMounted, h } from "vue";
import type { FormItemProps } from "../utils/types";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import { cloneDeep, isAllEmpty, deviceDetection } from "@pureadmin/utils";
import { BIZ_CODE } from "@hono-elplus-admin/shared";
import { usePublicHooks } from "../../hooks";

async function handleMenuOperationError(error: any, title: string, fallbackMessage: string) {
  const errorMessage = error?.msg || error?.message || fallbackMessage;
  if (error?.code !== BIZ_CODE.MENU_HOME_IN_USE) {
    message(errorMessage, { type: "error" });
    return;
  }

  try {
    await ElMessageBox.alert(errorMessage, title, {
      type: "warning",
      confirmButtonText: t("system.common.gotIt"),
      showClose: false,
      closeOnClickModal: false,
      closeOnPressEscape: false
    });
  } catch {
    // Alert is informational; closing it does not change menu state.
  }
}

/** 返回菜单类型对应的标签文案或颜色。 */
const getMenuType = (type, text = false) => {
  switch (type) {
    case 0:
      return text ? t("system.menu.menu") : "primary";
    case 1:
      return text ? t("system.menu.button") : "info";
  }
};

/** 保留匹配菜单及其祖先，维持搜索结果的树结构。 */
function filterMenusWithAncestors(list, keyword: string) {
  const menuMap = new Map(list.map(item => [item.id, item]));
  const includeIds = new Set<number>();
  for (const item of list) {
    if (!transformI18n(item.title).includes(keyword)) continue;
    let current = item;
    while (current) {
      includeIds.add(current.id);
      current = menuMap.get(current.parentId);
    }
  }
  return list.filter(item => includeIds.has(item.id));
}

/** 格式化上级菜单选项，排除按钮和当前菜单。 */
function formatHigherMenuOptions(treeList, currentId?: number) {
  if (!treeList || !treeList.length) return;
  const newTreeList = [];
  for (let i = 0; i < treeList.length; i++) {
    if (treeList[i].menuType === 1 || treeList[i].id === currentId) continue;
    treeList[i].children = formatHigherMenuOptions(treeList[i].children, currentId);
    newTreeList.push(treeList[i]);
  }
  return newTreeList;
}

export function useMenu() {
  const form = reactive({
    title: ""
  });

  const formRef = ref();
  const dataList = ref<any[]>([]);
  const flatMenuList = ref<any[]>([]);
  const loading = ref(true);
  const switchLoadMap = ref<Record<number, { loading: boolean }>>({});
  const { switchStyle } = usePublicHooks();

  const columns = computed<TableColumnList>(() => [
    {
      label: t("system.menu.name"),
      prop: "title",
      align: "left",
      cellRenderer: ({ row }) => (
        <>
          <span class="inline-block mr-1">
            {h(useRenderIcon(row.icon), {
              style: { paddingTop: "1px" }
            })}
          </span>
          <span>{transformI18n(row.title)}</span>
        </>
      )
    },
    {
      label: t("system.menu.type"),
      prop: "menuType",
      width: 100,
      cellRenderer: ({ row, props }) => (
        <el-tag size={props.size} type={getMenuType(row.menuType) as any} effect="plain">
          {getMenuType(row.menuType, true)}
        </el-tag>
      )
    },
    {
      label: t("system.menu.routePath"),
      prop: "path"
    },
    {
      label: t("system.menu.component"),
      prop: "component",
      formatter: ({ path, component }) => (isAllEmpty(component) ? path : component)
    },
    {
      label: t("system.menu.permission"),
      prop: "auths"
    },
    {
      label: t("system.common.sort"),
      prop: "rank",
      width: 100
    },
    {
      label: t("system.common.hide"),
      prop: "showLink",
      formatter: ({ showLink }) => t(showLink ? "system.common.no" : "system.common.yes"),
      width: 100
    },
    {
      label: t("system.common.status"),
      prop: "status",
      width: 100,
      cellRenderer: scope => (
        <el-switch
          size={scope.props.size === "small" ? "small" : "default"}
          loading={switchLoadMap.value[scope.row.id]?.loading}
          modelValue={scope.row.status}
          activeValue={1}
          inactiveValue={0}
          active-text={t("system.common.enable")}
          inactive-text={t("system.common.disable")}
          style={switchStyle}
          onChange={(value: number) => handleStatusChange(scope.row, scope.index, value)}
        />
      )
    },
    {
      label: t("system.common.actions"),
      fixed: "right",
      width: 210,
      slot: "operation"
    }
  ]);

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

  function openDialog(title = "add", row?: FormItemProps) {
    addDialog({
      get title() {
        return t(title === "add" ? "system.menu.add" : "system.menu.edit");
      },
      props: {
        formInline: {
          id: row?.id ?? null,
          menuType: row?.menuType ?? 0,
          higherMenuOptions: formatHigherMenuOptions(
            handleTree(cloneDeep(flatMenuList.value)),
            row?.id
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
          status: row?.status ?? 1
        }
      },
      width: "45%",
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
              const { code, msg } = await createMenu(menuPayload(curData));
              if (code !== 0) {
                message(msg || t("system.common.createFailed"), { type: "error" });
                return;
              }
              message(t("system.menu.created", { name: transformI18n(curData.title) }), {
                type: "success"
              });
            } else {
              try {
                const result = await updateMenu({ ...menuPayload(curData), id: row.id });
                if (result.code !== 0) {
                  await handleMenuOperationError(
                    result,
                    t(
                      curData.status === 0
                        ? "system.menu.cannotDisable"
                        : "system.common.updateFailed"
                    ),
                    t("system.common.updateFailed")
                  );
                  return;
                }
              } catch (error) {
                await handleMenuOperationError(
                  error,
                  t(
                    curData.status === 0
                      ? "system.menu.cannotDisable"
                      : "system.common.updateFailed"
                  ),
                  t("system.common.updateFailed")
                );
                return;
              }
              message(t("system.menu.updated", { name: transformI18n(curData.title) }), {
                type: "success"
              });
            }
            done();
            onSearch();
          }
        });
      }
    });
  }

  async function handleDelete(row) {
    try {
      const result = await deleteMenu({ id: row.id });
      if (result.code !== 0) {
        await handleMenuOperationError(
          result,
          t("system.menu.cannotDelete"),
          t("system.common.deleteFailed")
        );
        return;
      }
      message(t("system.menu.deleted", { name: transformI18n(row.title) }), { type: "success" });
      onSearch();
    } catch (error) {
      await handleMenuOperationError(
        error,
        t("system.menu.cannotDelete"),
        t("system.common.deleteFailed")
      );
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
          t(newStatus === 0 ? "system.menu.cannotDisable" : "system.common.operationFailed"),
          t("system.common.operationFailed")
        );
        return;
      }
      row.status = newStatus;
      message(t(newStatus === 1 ? "system.common.enabled" : "system.common.disabled"), {
        type: "success"
      });
    } catch (error) {
      row.status = oldStatus;
      await handleMenuOperationError(
        error,
        t(newStatus === 0 ? "system.menu.cannotDisable" : "system.common.operationFailed"),
        t("system.common.operationFailed")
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
    handleDelete
  };
}
