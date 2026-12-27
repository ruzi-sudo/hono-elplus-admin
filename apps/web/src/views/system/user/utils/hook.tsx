import "./reset.css";
import dayjs from "dayjs";
import editForm from "../form/index.vue";
import { zxcvbn } from "@zxcvbn-ts/core";
import { useI18n } from "vue-i18n";
import { message } from "@/utils/message";
import { usePublicHooks } from "../../hooks";
import { addDialog } from "@/components/ReDialog";
import { hasPerms } from "@/utils/auth";
import { $t } from "@/plugins/i18n";
import { useUserStoreHook } from "@/store/modules/user";
import type { PaginationProps } from "@pureadmin/table";
import type { FormItemProps } from "../utils/types";
import { getKeyList, isAllEmpty, deviceDetection } from "@pureadmin/utils";
import { REGEXP_PWD } from "@/views/login/utils/rule";
import {
  getUserList,
  createUser,
  updateUser,
  deleteUser,
  batchDeleteUser,
  resetPassword,
  resetUserTwoFactor,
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
  const { t } = useI18n();
  const userStore = useUserStoreHook();
  const canAssignRoles = computed(() => hasPerms("system-user:assign-role"));
  const canEditUsers = computed(() => hasPerms("system-user:edit"));
  const isAdmin = computed(() => userStore.role === "admin");
  const currentUsername = computed(() => userStore.username);

  function isProtectedUserRow(row?: { username?: string; roleCode?: string }) {
    if (!row) return false;
    if (!isAdmin.value && row.roleCode === "admin") return true;
    return false;
  }

  function isCurrentUserRow(row?: { username?: string }) {
    return Boolean(row?.username && row.username === currentUsername.value);
  }

  function canDeleteRow(row?: { username?: string; roleCode?: string }) {
    if (!row) return false;
    if (row.roleCode === "admin") return false;
    if (isCurrentUserRow(row)) return false;
    return true;
  }

  function canResetRowPassword(row?: { username?: string; roleCode?: string }) {
    if (!row) return false;
    if (isCurrentUserRow(row)) return false;
    if (isProtectedUserRow(row)) return false;
    return true;
  }

  function canResetRowTwoFactor(row?: {
    username?: string;
    roleCode?: string;
    twoFactorEnabled?: number;
  }) {
    if (!row) return false;
    if (row.twoFactorEnabled !== 1) return false;
    if (isCurrentUserRow(row)) return false;
    if (isProtectedUserRow(row)) return false;
    return true;
  }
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
      label: $t("systemUser.selectionCol"), // 如果需要表格多选，此处label必须设置
      type: "selection",
      fixed: "left",
      reserveSelection: true, // 数据刷新后保留选项
    },
    {
      label: $t("common.userId"),
      prop: "id",
      width: 90,
    },
    {
      label: $t("systemUser.username"),
      prop: "username",
      minWidth: 130,
    },
    {},
    {
      label: $t("common.email"),
      prop: "email",
      minWidth: 150,
    },
    {
      label: $t("systemUser.role"),
      prop: "roleCode",
      minWidth: 120,
      cellRenderer: ({ row }) => {
        const label = row.roleName || row.roleCode;
        if (!label)
          return (
            <el-tag type="info" size="small">
              {t("systemUser.unassigned")}
            </el-tag>
          );
        return <el-tag size="small">{label}</el-tag>;
      },
    },
    {
      label: $t("common.status"),
      prop: "status",
      minWidth: 90,
      cellRenderer: (scope) =>
        canEditUsers.value ? (
          <el-switch
            size={scope.props.size === "small" ? "small" : "default"}
            loading={switchLoadMap.value[scope.index]?.loading}
            v-model={scope.row.status}
            active-value={1}
            inactive-value={0}
            active-text={t("common.statusEnabled")}
            inactive-text={t("common.statusDisabled")}
            inline-prompt
            disabled={
              isCurrentUserRow(scope.row) || isProtectedUserRow(scope.row)
            }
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
    },
    {
      label: $t("systemUser.twoFactor"),
      prop: "twoFactorEnabled",
      minWidth: 110,
      cellRenderer: ({ row }) => {
        if (row.twoFactorEnabled !== 1) {
          return (
            <el-tag type="info" size="small">
              {t("common.statusDisabled")}
            </el-tag>
          );
        }
        if (!row.twoFactorConfirmedAt) {
          return (
            <el-tag type="warning" size="small">
              {t("systemUser.twoFactorPendingBind")}
            </el-tag>
          );
        }
        return (
          <el-tag type="success" size="small">
            {t("common.statusEnabled")}
          </el-tag>
        );
      },
    },
    {
      label: $t("common.createdAt"),
      minWidth: 90,
      prop: "createdAt",
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ createdAt }) =>
        dayjs(createdAt).format("YYYY-MM-DD HH:mm:ss"),
    },
    {
      label: $t("common.operation"),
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
  const pwdProgress = computed(() => [
    { color: "#e74242", text: t("systemUser.pwdVeryWeak") },
    { color: "#EFBD47", text: t("systemUser.pwdWeak") },
    { color: "#ffa500", text: t("systemUser.pwdNormal") },
    { color: "#1bbf1b", text: t("systemUser.pwdStrong") },
    { color: "#008000", text: t("systemUser.pwdVeryStrong") },
  ]);
  // 当前密码强度（0-4）
  const curScore = ref();
  async function onChange({ row, index }) {
    try {
      await ElMessageBox.confirm(
        t("systemUser.confirmToggleStatus", {
          action: row.status === 0 ? t("common.disabled") : t("common.enabled"),
          username: row.username,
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
      await updateUser({
        id: row.id,
        status: row.status,
      });
      message(t("systemUser.statusUpdateSuccess"), { type: "success" });
    } catch (error: any) {
      row.status === 0 ? (row.status = 1) : (row.status = 0);
      message(error?.message || t("systemUser.statusUpdateFailed"), {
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
      await deleteUser({ id: row.id });
      message(t("systemUser.deletedUser", { username: row.username }), {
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
      return message(t("systemUser.selectUsersToDelete"), { type: "warning" });
    try {
      await batchDeleteUser({ ids });
      message(t("systemUser.batchDeletedUsers", { count: ids.length }), {
        type: "success",
      });
      tableRef.value.getTableRef().clearSelection();
      onSearch();
    } catch (error: any) {
      message(error?.message || t("systemUser.batchDeleteFailed"), {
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
      message(error?.message || t("systemUser.queryFailed"), { type: "error" });
    } finally {
      loading.value = false;
    }
  }

  const resetForm = (formEl) => {
    if (!formEl) return;
    formEl.resetFields();
    onSearch();
  };

  function openDialog(mode: "add" | "edit" = "add", row?: FormItemProps) {
    const initialRoleId = row?.roleId ?? null;
    const isAdd = mode === "add";
    addDialog({
      title: isAdd
        ? t("systemUser.dialogAddTitle")
        : t("systemUser.dialogEditTitle"),
      props: {
        formInline: {
          title: mode,
          id: row?.id ?? null,
          username: row?.username ?? "",
          password: row?.password ?? "",
          email: row?.email ?? "",
          roleId: canAssignRoles.value
            ? isAdd
              ? isAdmin.value
                ? 2
                : null
              : initialRoleId
            : undefined,
          roleName: row?.roleName || (row as any)?.roleCode || "",
          status: row?.status ?? 1,
          singleSession: row?.singleSession ?? 0,
          twoFactorEnabled: row?.twoFactorEnabled ?? 0,
          twoFactorConfirmedAt: row?.twoFactorConfirmedAt ?? null,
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
              const normalizedRoleId =
                typeof curData.roleId === "number" ? curData.roleId : null;
              if (isAdd) {
                await createUser({
                  username: curData.username,
                  password: curData.password,
                  email: curData.email,
                  status: curData.status,
                  singleSession: curData.singleSession ?? 0,
                  twoFactorEnabled: curData.twoFactorEnabled ?? 0,
                  remark: curData.remark,
                  ...(canAssignRoles.value ? { roleId: normalizedRoleId } : {}),
                });
                message(
                  t("systemUser.createdUser", { username: curData.username }),
                  { type: "success" },
                );
              } else {
                const editingSelfAsNonAdmin =
                  !isAdmin.value && isCurrentUserRow(row as any);
                const roleChanged =
                  !editingSelfAsNonAdmin &&
                  canAssignRoles.value &&
                  normalizedRoleId !== initialRoleId;
                const initialTwoFactorEnabled = row?.twoFactorEnabled ?? 0;
                const nextTwoFactorEnabled = curData.twoFactorEnabled ?? 0;
                const twoFactorChanged =
                  !editingSelfAsNonAdmin &&
                  nextTwoFactorEnabled !== initialTwoFactorEnabled;
                await updateUser({
                  id: curData.id,
                  username: curData.username,
                  email: curData.email,
                  ...(editingSelfAsNonAdmin
                    ? {}
                    : { singleSession: curData.singleSession ?? 0 }),
                  ...(twoFactorChanged
                    ? { twoFactorEnabled: nextTwoFactorEnabled }
                    : {}),
                  remark: curData.remark,
                  ...(roleChanged ? { roleId: normalizedRoleId } : {}),
                });
                message(
                  t("systemUser.updatedUser", { username: curData.username }),
                  { type: "success" },
                );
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

  watch(
    pwdForm,
    ({ newPwd }) =>
      (curScore.value = isAllEmpty(newPwd) ? -1 : zxcvbn(newPwd).score),
  );

  /** 重置密码 */
  function handleReset(row) {
    addDialog({
      title: t("systemUser.resetPasswordTitle", { username: row.username }),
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
                  message: t("systemUser.newPasswordRequired"),
                  trigger: "blur",
                },
                {
                  validator: (_rule, value, callback) => {
                    if (!REGEXP_PWD.test(value)) {
                      callback(new Error(t("login.purePassWordRuleReg")));
                    } else {
                      callback();
                    }
                  },
                  trigger: "blur",
                },
              ]}
            >
              <ElInput
                clearable
                show-password
                type="password"
                v-model={pwdForm.newPwd}
                placeholder={t("systemUser.newPasswordPlaceholder")}
              />
            </ElFormItem>
          </ElForm>
          <div class="my-4 flex">
            {pwdProgress.value.map(({ color, text }, idx) => (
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
              message(
                t("systemUser.resetPasswordSuccess", {
                  username: row.username,
                }),
                {
                  type: "success",
                },
              );
              done();
              onSearch();
            } catch (error: any) {
              message(error?.message || t("systemUser.resetPasswordFailed"), {
                type: "error",
              });
            }
          }
        });
      },
    });
  }

  /** 管理员重置用户 2FA */
  async function handleResetTwoFactor(row: { id: number; username: string }) {
    try {
      await ElMessageBox.confirm(
        t("systemUser.confirmResetTwoFactor", { username: row.username }),
        t("common.systemTip"),
        {
          confirmButtonText: t("common.confirm"),
          cancelButtonText: t("common.cancel"),
          type: "warning",
          draggable: true,
        },
      );
    } catch {
      return;
    }

    try {
      await resetUserTwoFactor({ id: row.id });
      message(
        t("systemUser.resetTwoFactorSuccess", { username: row.username }),
        {
          type: "success",
        },
      );
      onSearch();
    } catch (error: any) {
      message(error?.message || t("systemUser.resetTwoFactorFailed"), {
        type: "error",
      });
    }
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
    handleResetTwoFactor,
    isProtectedUserRow,
    canDeleteRow,
    canResetRowPassword,
    canResetRowTwoFactor,
    handleSizeChange,
    onSelectionCancel,
    handleCurrentChange,
    handleSortChange,
    handleSelectionChange,
  };
}
