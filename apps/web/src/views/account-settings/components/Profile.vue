<script setup lang="ts">
import { message } from "@/utils/message";
import { onMounted, reactive, ref } from "vue";
import {
  type UserInfo,
  getMine,
  resetMinePassword,
  updateMine,
} from "@/api/user";
import type { FormInstance, FormRules } from "element-plus";
import { deviceDetection, storageLocal } from "@pureadmin/utils";
import { useUserStoreHook } from "@/store/modules/user";
import { userKey, type DataInfo } from "@/utils/auth";
import { getAsyncRoutesCacheKey } from "@/router/async-route-cache";

defineOptions({
  name: "Profile",
});

const passwordDialogVisible = ref(false);
const userInfoFormRef = ref<FormInstance>();
const passwordFormRef = ref<FormInstance>();

const userInfos = reactive({
  id: null as number | null,
  username: "",
  email: "",
  roleIds: [] as number[],
  roles: [] as string[],
  roleNames: [] as string[],
  status: 1,
  remark: "",
  description: "",
});

const passwordForm = reactive({
  currentPassword: "",
  password: "",
  confirmPassword: "",
});

const rules = reactive<FormRules<UserInfo & { id: number | null }>>({
  username: [{ required: true, message: "用户名必填", trigger: "blur" }],
  email: [
    { required: true, message: "邮箱必填", trigger: "blur" },
    { type: "email", message: "邮箱格式不正确", trigger: ["blur", "change"] },
  ],
});

const passwordRules = reactive<FormRules>({
  currentPassword: [
    { required: true, message: "请输入当前密码", trigger: "blur" },
    { min: 6, message: "密码至少 6 位", trigger: "blur" },
  ],
  password: [
    { required: true, message: "请输入新密码", trigger: "blur" },
    { min: 6, message: "密码至少 6 位", trigger: "blur" },
  ],
  confirmPassword: [
    { required: true, message: "请确认新密码", trigger: "blur" },
    {
      validator: (_rule, value, callback) => {
        if (value !== passwordForm.password) {
          callback(new Error("两次输入的密码不一致"));
          return;
        }
        callback();
      },
      trigger: ["blur", "change"],
    },
  ],
});

// 更新信息
const onSubmit = async (formEl: FormInstance) => {
  if (!userInfos.id) return;
  await formEl.validate(async (valid) => {
    if (!valid) return;
    try {
      const { code, message: msg } = await updateMine({
        username: userInfos.username,
        email: userInfos.email,
        remark: userInfos.description,
      });
      if (code !== 0) {
        message(msg || "更新信息失败", { type: "error" });
        return;
      }
      const storedUser = storageLocal().getItem<DataInfo<number>>(userKey);
      if (storedUser?.username && storedUser.username !== userInfos.username) {
        storageLocal().removeItem(getAsyncRoutesCacheKey(storedUser.username));
      }
      useUserStoreHook().SET_USERNAME(userInfos.username);
      if (storedUser) {
        storageLocal().setItem(userKey, {
          ...storedUser,
          username: userInfos.username,
        });
      }
      message("更新信息成功", { type: "success" });
    } catch (error: any) {
      message(error?.message || "更新信息失败", { type: "error" });
    }
  });
};

const openPasswordDialog = () => {
  passwordForm.currentPassword = "";
  passwordForm.password = "";
  passwordForm.confirmPassword = "";
  passwordDialogVisible.value = true;
};

const handleResetPassword = async () => {
  if (!userInfos.id || !passwordFormRef.value) return;
  await passwordFormRef.value.validate(async (valid) => {
    if (!valid) return;
    try {
      const { code, message: msg } = await resetMinePassword({
        currentPassword: passwordForm.currentPassword,
        password: passwordForm.password,
      });
      if (code !== 0) {
        message(msg || "重置密码失败", { type: "error" });
        return;
      }
      message("密码已更新，请重新登录", { type: "success" });
      passwordDialogVisible.value = false;
      useUserStoreHook().clearLoginState();
    } catch (error: any) {
      message(error?.message || "重置密码失败", { type: "error" });
    }
  });
};

onMounted(async () => {
  try {
    const { code, data } = await getMine();
    if (code === 0) {
      Object.assign(userInfos, data);
      userInfos.description = data.description || data.remark || "";
    }
  } catch (error: any) {
    message(error?.message || "加载个人信息失败", { type: "error" });
  }
});
</script>

<template>
  <div :class="['min-w-45', deviceDetection() ? 'max-w-full' : 'max-w-[70%]']">
    <h3 class="my-8!">个人信息</h3>
    <el-form
      ref="userInfoFormRef"
      label-position="top"
      :rules="rules"
      :model="userInfos"
    >
      <el-form-item label="头像">
        <el-avatar :size="80">
          {{ Array.from(userInfos.username.trim() || "?")[0].toUpperCase() }}
        </el-avatar>
      </el-form-item>
      <el-form-item label="用户名" prop="username">
        <el-input v-model="userInfos.username" placeholder="请输入用户名" />
      </el-form-item>
      <el-form-item label="邮箱" prop="email">
        <el-input
          v-model="userInfos.email"
          placeholder="请输入邮箱"
          clearable
        />
      </el-form-item>
      <el-form-item label="角色">
        <el-tag v-for="role in userInfos.roleNames" :key="role" class="mr-2!">
          {{ role }}
        </el-tag>
      </el-form-item>
      <el-form-item label="状态">
        <el-switch
          v-model="userInfos.status"
          disabled
          inline-prompt
          :active-value="1"
          :inactive-value="0"
          active-text="启用"
          inactive-text="停用"
        />
      </el-form-item>
      <el-form-item label="简介">
        <el-input
          v-model="userInfos.description"
          placeholder="请输入简介"
          type="textarea"
          :autosize="{ minRows: 6, maxRows: 8 }"
          maxlength="56"
          show-word-limit
        />
      </el-form-item>
      <el-button type="primary" @click="onSubmit(userInfoFormRef)">
        更新信息
      </el-button>
      <el-button @click="openPasswordDialog">重置密码</el-button>
    </el-form>
    <el-dialog
      v-model="passwordDialogVisible"
      width="30%"
      title="重置密码"
      destroy-on-close
      :closeOnClickModal="false"
      :fullscreen="deviceDetection()"
    >
      <el-form
        ref="passwordFormRef"
        :model="passwordForm"
        :rules="passwordRules"
        label-position="top"
      >
        <el-form-item label="当前密码" prop="currentPassword">
          <el-input
            v-model="passwordForm.currentPassword"
            type="password"
            show-password
            placeholder="请输入当前密码"
          />
        </el-form-item>
        <el-form-item label="新密码" prop="password">
          <el-input
            v-model="passwordForm.password"
            type="password"
            show-password
            placeholder="请输入新密码"
          />
        </el-form-item>
        <el-form-item label="确认密码" prop="confirmPassword">
          <el-input
            v-model="passwordForm.confirmPassword"
            type="password"
            show-password
            placeholder="请再次输入新密码"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button bg text @click="passwordDialogVisible = false">
          取消
        </el-button>
        <el-button bg text type="primary" @click="handleResetPassword">
          确定
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>
