import "./reset.css";
import { i18n } from "@/plugins/i18n";
const t = i18n.global.t;
import { statusFilter } from "../../request-payload";
import dayjs from "dayjs";
import editForm from "../form/index.vue";
import { getPasswordStrength } from "./password-strength";
import { message } from "@/utils/message";
import { usePublicHooks } from "../../hooks";
import { addDialog } from "@/components/ReDialog";
import { hasPerms } from "@/utils/auth";
import type { PaginationProps } from "@pureadmin/table";
import type { FormItemProps } from "../utils/types";
import { getKeyList, deviceDetection } from "@pureadmin/utils";
import {
  getUserList,
  createUser,
  updateUser,
  deleteUser,
  batchDeleteUser,
  resetPassword
} from "@/api/system";
import { ElForm, ElInput, ElFormItem, ElProgress, ElMessageBox } from "element-plus";
import { type Ref, h, ref, toRaw, watch, computed, reactive, onMounted } from "vue";

export function useUser(tableRef: Ref) {
  const canAssignRoles = hasPerms("system-user:assign-role");
  const canEditUsers = hasPerms("system-user:edit");
  const form = reactive({
    username: "",
    email: "",
    status: ""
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
    background: true
  });
  const sortState = reactive<{ sortBy?: "createTime"; sortOrder?: "asc" | "desc" }>({});
  const columns = computed<TableColumnList>(() => [
    {
      label: t("system.common.selection"), // 如果需要表格多选，此处label必须设置
      type: "selection",
      fixed: "left",
      reserveSelection: true // 数据刷新后保留选项
    },
    {
      label: t("system.user.id"),
      prop: "id",
      width: 90
    },
    {
      label: t("system.user.username"),
      prop: "username",
      minWidth: 130
    },
    {},
    {
      label: t("system.user.email"),
      prop: "email",
      minWidth: 150
    },
    {
      label: t("system.user.roles"),
      prop: "roles",
      minWidth: 120,
      cellRenderer: ({ row }) => {
        const roles = row.roles || [];
        if (!roles.length)
          return (
            <el-tag type="info" size="small">
              {t("system.user.unassigned")}
            </el-tag>
          );
        const visible = roles.slice(0, 2);
        const rest = roles.slice(2);
        return (
          <span>
            {visible.map(r => (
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
      }
    },
    {
      label: t("system.common.status"),
      prop: "status",
      minWidth: 90,
      cellRenderer: scope =>
        canEditUsers ? (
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
        ) : (
          <el-tag type={scope.row.status === 1 ? "success" : "info"} size="small">
            {t(scope.row.status === 1 ? "system.common.enabled" : "system.common.disabled")}
          </el-tag>
        )
    },
    {
      label: t("system.common.createdAt"),
      minWidth: 90,
      prop: "createTime",
      sortable: "custom",
      sortOrders: ["ascending", "descending"],
      formatter: ({ createTime }) => dayjs(createTime).format("YYYY-MM-DD HH:mm:ss")
    },
    {
      label: t("system.common.actions"),
      fixed: "right",
      width: 180,
      slot: "operation"
    }
  ]);
  const buttonClass = computed(() => {
    return [
      "h-5!",
      "reset-margin",
      "text-gray-500!",
      "dark:text-white!",
      "dark:hover:text-primary!"
    ];
  });
  // 重置的新密码
  const pwdForm = reactive({
    newPwd: ""
  });
  const pwdProgress = computed(() => [
    { color: "#e74242", text: t("system.user.strengthVeryWeak") },
    { color: "#EFBD47", text: t("system.user.strengthWeak") },
    { color: "#ffa500", text: t("system.user.strengthFair") },
    { color: "#1bbf1b", text: t("system.user.strengthStrong") },
    { color: "#008000", text: t("system.user.strengthVeryStrong") }
  ]);
  // 当前密码强度（0-4）
  const curScore = ref();
  async function onChange({ row, index }) {
    try {
      await ElMessageBox.confirm(
        t("system.user.confirmStatus", {
          action: t(row.status === 0 ? "system.common.disable" : "system.common.enable"),
          name: row.username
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
    const { code } = await updateUser({ id: row.id, status: row.status });
    switchLoadMap.value[index] = {
      ...switchLoadMap.value[index],
      loading: false
    };
    if (code === 0) {
      message(t("system.user.statusUpdated"), { type: "success" });
    } else {
      row.status === 0 ? (row.status = 1) : (row.status = 0);
    }
  }

  async function handleDelete(row) {
    const { code } = await deleteUser({ id: row.id });
    if (code === 0) {
      message(t("system.user.deleted", { name: row.username }), { type: "success" });
      onSearch();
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
    if (!ids.length) return message(t("system.user.selectToDelete"), { type: "warning" });
    const { code } = await batchDeleteUser({ ids });
    if (code === 0) {
      message(t("system.user.batchDeleted", { count: ids.length }), { type: "success" });
      tableRef.value.getTableRef().clearSelection();
      onSearch();
    }
  }

  async function onSearch() {
    loading.value = true;
    const { code, data } = await getUserList({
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
    addDialog({
      get title() {
        return t(title === "add" ? "system.user.add" : "system.user.edit");
      },
      props: {
        formInline: {
          title,
          id: row?.id ?? null,
          username: row?.username ?? "",
          password: row?.password ?? "",
          email: row?.email ?? "",
          roleIds: canAssignRoles
            ? (row?.roleIds ?? (title === "add" ? [2] : undefined))
            : undefined,
          status: row?.status ?? 1,
          remark: row?.remark ?? ""
        }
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
        FormRef.validate(async valid => {
          if (valid) {
            const payload = { ...curData };
            if (!canAssignRoles) delete payload.roleIds;
            if (title === "add") {
              const { code, msg } = await createUser(payload);
              if (code !== 0) {
                message(msg || t("system.common.createFailed"), { type: "error" });
                return;
              }
              message(t("system.user.created", { name: curData.username }), { type: "success" });
            } else {
              const { code, msg } = await updateUser({
                id: curData.id,
                ...payload
              });
              if (code !== 0) {
                message(msg || t("system.common.updateFailed"), { type: "error" });
                return;
              }
              message(t("system.user.updated", { name: curData.username }), { type: "success" });
            }
            done();
            onSearch();
          }
        });
      }
    });
  }

  watch(pwdForm, ({ newPwd }) => (curScore.value = getPasswordStrength(newPwd)));

  /** 重置密码 */
  function handleReset(row) {
    addDialog({
      get title() {
        return t("system.user.resetPasswordTitle", { name: row.username });
      },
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
                  message: t("system.user.enterNewPassword"),
                  trigger: "blur"
                }
              ]}
            >
              <ElInput
                clearable
                show-password
                type="password"
                v-model={pwdForm.newPwd}
                placeholder={t("system.user.enterNewPassword")}
              />
            </ElFormItem>
          </ElForm>
          <div class="my-4 flex">
            {pwdProgress.value.map(({ color, text }, idx) => (
              <div class="w-[19vw]" style={{ marginLeft: idx !== 0 ? "4px" : 0 }}>
                <ElProgress
                  striped
                  striped-flow
                  duration={curScore.value === idx ? 6 : 0}
                  percentage={curScore.value >= idx ? 100 : 0}
                  color={color}
                  stroke-width={10}
                  show-text={false}
                />
                <p class="text-center" style={{ color: curScore.value === idx ? color : "" }}>
                  {text}
                </p>
              </div>
            ))}
          </div>
        </>
      ),
      closeCallBack: () => (pwdForm.newPwd = ""),
      beforeSure: async done => {
        ruleFormRef.value.validate(async valid => {
          if (valid) {
            const { code, msg } = await resetPassword({
              id: row.id,
              password: pwdForm.newPwd
            });
            if (code !== 0) {
              message(msg || t("system.common.resetFailed"), { type: "error" });
              return;
            }
            message(t("system.user.passwordReset", { name: row.username }), {
              type: "success"
            });
            done();
            onSearch();
          }
        });
      }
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
    handleSelectionChange
  };
}
