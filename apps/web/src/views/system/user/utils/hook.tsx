import "./reset.css";
import dayjs from "dayjs";
import editForm from "../form/index.vue";
import { zxcvbn } from "@zxcvbn-ts/core";
import { message } from "@/utils/message";
import { usePublicHooks } from "../../hooks";
import { addDialog } from "@/components/ReDialog";
import { hasPerms } from "@/utils/auth";
import { useUserStoreHook } from "@/store/modules/user";
import type { PaginationProps } from "@pureadmin/table";
import type { FormItemProps } from "../utils/types";
import { getKeyList, isAllEmpty, deviceDetection } from "@pureadmin/utils";
import {
  getUserList,
  createUser,
  updateUser,
  deleteUser,
  batchDeleteUser,
  resetPassword,
} from "@/api/system";
import {
  ElForm,
  ElInput,
  ElFormItem,
  ElProgress,
  ElMessageBox,
} from "element-plus";
import {
  type Ref,
  h,
  ref,
  toRaw,
  watch,
  computed,
  reactive,
  onMounted,
} from "vue";

export function useUser(tableRef: Ref) {
  const canAssignRoles = hasPerms("system-user:assign-role");
  const canEditUsers = hasPerms("system-user:edit");
  const isAdmin = useUserStoreHook().roles.includes("admin");
  const form = reactive({
    username: "",
    email: "",
    status: "",
  });
  const formRef = ref();
  const ruleFormRef = ref();
  const dataList = ref([]);
  const loading = ref(true);
  const switchLoadMap = ref({});
  const { switchStyle } = usePublicHooks();
  const selectedNum = ref(0);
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
      label: "勾选列", // 如果需要表格多选，此处label必须设置
      type: "selection",
      fixed: "left",
      reserveSelection: true, // 数据刷新后保留选项
    },
    {
      label: "用户ID",
      prop: "id",
      width: 90,
    },
    {
      label: "用户名称",
      prop: "username",
      minWidth: 130,
    },
    {},
    {
      label: "邮箱",
      prop: "email",
      minWidth: 150,
    },
    {
      label: "角色",
      prop: "roles",
      minWidth: 120,
      cellRenderer: ({ row }) => {
        const roles = row.roles || [];
        if (!roles.length)
          return (
            <el-tag type="info" size="small">
              未分配
            </el-tag>
          );
        const visible = roles.slice(0, 2);
        const rest = roles.slice(2);
        return (
          <span>
            {visible.map((r) => (
              <el-tag class="mr-1" size="small">
                {r}
              </el-tag>
            ))}
            {rest.length > 0 && (
              <el-tooltip content={rest.join("、")} placement="top">
                <el-tag size="small">+{rest.length}</el-tag>
              </el-tooltip>
            )}
          </span>
        );
      },
    },
    {
      label: "状态",
      prop: "status",
      minWidth: 90,
      cellRenderer: (scope) =>
        canEditUsers ? (
          <el-switch
            size={scope.props.size === "small" ? "small" : "default"}
            loading={switchLoadMap.value[scope.index]?.loading}
            v-model={scope.row.status}
            active-value={1}
            inactive-value={0}
            active-text="已启用"
            inactive-text="已停用"
            inline-prompt
            style={switchStyle.value}
            onChange={() => onChange(scope as any)}
          />
        ) : (
          <el-tag
            type={scope.row.status === 1 ? "success" : "info"}
            size="small"
          >
            {scope.row.status === 1 ? "已启用" : "已停用"}
          </el-tag>
        ),
    },
    {
      label: "创建时间",
      minWidth: 90,
      prop: "createdAt",
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ createdAt }) =>
        dayjs(createdAt).format("YYYY-MM-DD HH:mm:ss"),
    },
    {
      label: "操作",
      fixed: "right",
      width: 180,
      slot: "operation",
    },
  ];
  const buttonClass = computed(() => {
    return [
      "h-5!",
      "reset-margin",
      "text-gray-500!",
      "dark:text-white!",
      "dark:hover:text-primary!",
    ];
  });
  // 重置的新密码
  const pwdForm = reactive({
    newPwd: "",
  });
  const pwdProgress = [
    { color: "#e74242", text: "非常弱" },
    { color: "#EFBD47", text: "弱" },
    { color: "#ffa500", text: "一般" },
    { color: "#1bbf1b", text: "强" },
    { color: "#008000", text: "非常强" },
  ];
  // 当前密码强度（0-4）
  const curScore = ref();
  async function onChange({ row, index }) {
    try {
      await ElMessageBox.confirm(
        `确认要<strong>${
          row.status === 0 ? "停用" : "启用"
        }</strong><strong style='color:var(--el-color-primary)'>${
          row.username
        }</strong>用户吗?`,
        "系统提示",
        {
          confirmButtonText: "确定",
          cancelButtonText: "取消",
          type: "warning",
          dangerouslyUseHTMLString: true,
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
      await updateUser({
        id: row.id,
        status: row.status,
      });
      message("已成功修改用户状态", { type: "success" });
    } catch (error: any) {
      row.status === 0 ? (row.status = 1) : (row.status = 0);
      message(error?.message || "修改用户状态失败", { type: "error" });
    } finally {
      switchLoadMap.value[index] = {
        ...switchLoadMap.value[index],
        loading: false,
      };
    }
  }

  async function handleDelete(row) {
    try {
      await deleteUser({ id: row.id });
      message(`已删除用户 ${row.username}`, { type: "success" });
      onSearch();
    } catch (error: any) {
      message(error?.message || "删除失败", { type: "error" });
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
      return message("请先选择要删除的用户", { type: "warning" });
    try {
      await batchDeleteUser({ ids });
      message(`已删除 ${ids.length} 个用户`, { type: "success" });
      tableRef.value.getTableRef().clearSelection();
      onSearch();
    } catch (error: any) {
      message(error?.message || "批量删除失败", { type: "error" });
    }
  }

  async function onSearch() {
    loading.value = true;
    try {
      const sort =
        sortState.sortBy && sortState.sortOrder
          ? `${sortState.sortBy},${sortState.sortOrder}`
          : undefined;
      const { data, pagination: pageInfo } = await getUserList({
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
      message(error?.message || "查询用户列表失败", { type: "error" });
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

  function sameRoleSet(left?: number[], right?: number[]) {
    const a = [...new Set(left ?? [])].sort((x, y) => x - y);
    const b = [...new Set(right ?? [])].sort((x, y) => x - y);
    return a.length === b.length && a.every((val, idx) => val === b[idx]);
  }

  function openDialog(title = "新增", row?: FormItemProps) {
    const initialRoleIds = row?.roleIds ? [...row.roleIds] : undefined;
    addDialog({
      title: `${title}用户`,
      props: {
        formInline: {
          title,
          id: row?.id ?? null,
          username: row?.username ?? "",
          password: row?.password ?? "",
          email: row?.email ?? "",
          roleIds: canAssignRoles
            ? (initialRoleIds ?? (title === "新增" ? (isAdmin ? [2] : []) : []))
            : undefined,
          status: row?.status ?? 1,
          remark: row?.remark ?? "",
        },
      },
      width: "46%",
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
              if (title === "新增") {
                await createUser({
                  username: curData.username,
                  password: curData.password,
                  email: curData.email,
                  status: curData.status,
                  remark: curData.remark,
                  ...(canAssignRoles && Array.isArray(curData.roleIds)
                    ? { roleIds: curData.roleIds }
                    : {}),
                });
                message(`已新增用户 ${curData.username}`, { type: "success" });
              } else {
                const rolesChanged =
                  canAssignRoles &&
                  Array.isArray(curData.roleIds) &&
                  !sameRoleSet(curData.roleIds, initialRoleIds);
                await updateUser({
                  id: curData.id,
                  username: curData.username,
                  email: curData.email,
                  remark: curData.remark,
                  ...(rolesChanged ? { roleIds: curData.roleIds } : {}),
                });
                message(`已修改用户 ${curData.username}`, { type: "success" });
              }
              done();
              onSearch();
            } catch (error: any) {
              message(
                error?.message || (title === "新增" ? "创建失败" : "修改失败"),
                { type: "error" },
              );
            }
          }
        });
      },
    });
  }

  watch(
    pwdForm,
    ({ newPwd }) =>
      (curScore.value = isAllEmpty(newPwd) ? -1 : zxcvbn(newPwd).score),
  );

  /** 重置密码 */
  function handleReset(row) {
    addDialog({
      title: `重置 ${row.username} 用户的密码`,
      width: "30%",
      draggable: true,
      closeOnClickModal: false,
      fullscreen: deviceDetection(),
      contentRenderer: () => (
        <>
          <ElForm ref={ruleFormRef} model={pwdForm}>
            <ElFormItem
              prop="newPwd"
              rules={[
                {
                  required: true,
                  message: "请输入新密码",
                  trigger: "blur",
                },
              ]}
            >
              <ElInput
                clearable
                show-password
                type="password"
                v-model={pwdForm.newPwd}
                placeholder="请输入新密码"
              />
            </ElFormItem>
          </ElForm>
          <div class="my-4 flex">
            {pwdProgress.map(({ color, text }, idx) => (
              <div
                class="w-[19vw]"
                style={{ marginLeft: idx !== 0 ? "4px" : 0 }}
              >
                <ElProgress
                  striped
                  striped-flow
                  duration={curScore.value === idx ? 6 : 0}
                  percentage={curScore.value >= idx ? 100 : 0}
                  color={color}
                  stroke-width={10}
                  show-text={false}
                />
                <p
                  class="text-center"
                  style={{ color: curScore.value === idx ? color : "" }}
                >
                  {text}
                </p>
              </div>
            ))}
          </div>
        </>
      ),
      closeCallBack: () => (pwdForm.newPwd = ""),
      beforeSure: async (done) => {
        ruleFormRef.value.validate(async (valid) => {
          if (valid) {
            try {
              await resetPassword({
                id: row.id,
                password: pwdForm.newPwd,
              });
              message(`已成功重置 ${row.username} 用户的密码`, {
                type: "success",
              });
              done();
              onSearch();
            } catch (error: any) {
              message(error?.message || "重置失败", { type: "error" });
            }
          }
        });
      },
    });
  }

  onMounted(async () => {
    onSearch();
  });

  return {
    form,
    loading,
    columns,
    dataList,
    selectedNum,
    pagination,
    buttonClass,
    deviceDetection,
    onSearch,
    resetForm,
    onbatchDel,
    openDialog,
    handleDelete,
    handleReset,
    handleSizeChange,
    onSelectionCancel,
    handleCurrentChange,
    handleSortChange,
    handleSelectionChange,
  };
}
