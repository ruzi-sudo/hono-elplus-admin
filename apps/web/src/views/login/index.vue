<script setup lang="ts">
import { useI18n } from "vue-i18n";
import Motion from "./utils/motion";
import { useRouter } from "vue-router";
import { message } from "@/utils/message";
import { loginRules } from "./utils/rule";
import TypeIt from "@/components/ReTypeit";
import { debounce } from "@pureadmin/utils";
import { useNav } from "@/layout/hooks/useNav";
import { useEventListener } from "@vueuse/core";
import type { FormInstance } from "element-plus";
import { $t, transformI18n } from "@/plugins/i18n";
import { useLayout } from "@/layout/hooks/useLayout";
import LoginRegist from "./components/LoginRegist.vue";
import LoginTwoFactor from "./components/LoginTwoFactor.vue";
import {
  type LoginResult,
  type TwoFactorChallengeResult,
  isTwoFactorChallenge,
} from "@/api/user";
import { useUserStoreHook } from "@/store/modules/user";
import { prefetchClientPublicIp } from "@/utils/http/public-ip";
import { resetRouter } from "@/router";
import { initRouter, getRoleHomeMenu } from "@/router/utils";
import { bg, avatar, illustration } from "./utils/static";
import { ref, shallowRef, toRaw, reactive, computed, watch } from "vue";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import { useTranslationLang } from "@/layout/hooks/useTranslationLang";
import { useDataThemeChange } from "@/layout/hooks/useDataThemeChange";

import dayIcon from "@/assets/svg/day.svg?component";
import darkIcon from "@/assets/svg/dark.svg?component";
import globalization from "@/assets/svg/globalization.svg?component";
import Lock from "~icons/ri/lock-fill";
import Check from "~icons/ep/check";
import User from "~icons/ri/user-3-fill";

defineOptions({
  name: "Login",
});

const router = useRouter();
const loading = shallowRef(false);
const disabled = shallowRef(false);
const ruleFormRef = ref<FormInstance>();
const twoFactorChallenge = shallowRef<TwoFactorChallengeResult | null>(null);
const currentPage = computed(() => {
  return useUserStoreHook().currentPage;
});
if (![0, 3].includes(useUserStoreHook().currentPage)) {
  useUserStoreHook().SET_CURRENTPAGE(0);
}

watch(currentPage, (page) => {
  if (page !== 0) {
    twoFactorChallenge.value = null;
  }
});

const { t } = useI18n();
const { initStorage } = useLayout();
initStorage();
void prefetchClientPublicIp();
const { dataTheme, themeMode, dataThemeChange } = useDataThemeChange();
dataThemeChange(themeMode.value);
const { title, getDropdownItemStyle, getDropdownItemClass } = useNav();
const { locale, translationCh, translationTw, translationEn } =
  useTranslationLang();

const ruleForm = reactive({
  username: "",
  password: "",
});

const completeSessionLogin = async (session: LoginResult) => {
  disabled.value = true;
  try {
    // 清理旧账号路由后获取后端路由
    resetRouter();
    await initRouter();
    const homeMenu = getRoleHomeMenu(session.homePath, true);
    const homeTarget =
      homeMenu?.path && homeMenu.path !== "/" ? homeMenu.path : "/error/403";
    await router.push(homeTarget);
    message(t("login.pureLoginSuccess"), { type: "success" });
  } catch (err: any) {
    void useUserStoreHook().logOut();
    message(err?.message || err || t("login.pureLoginFail"), {
      type: "error",
    });
  } finally {
    disabled.value = false;
  }
};

const handleBackToPasswordLogin = () => {
  twoFactorChallenge.value = null;
  ruleForm.password = "";
};

const onLogin = async (formEl: FormInstance | undefined) => {
  if (!formEl) return;
  await formEl.validate(async (valid) => {
    if (!valid) return;
    loading.value = true;
    try {
      const { data } = await useUserStoreHook().loginByUsername({
        username: ruleForm.username,
        password: ruleForm.password,
      });
      if (isTwoFactorChallenge(data)) {
        twoFactorChallenge.value = data;
        ruleForm.password = "";
        return;
      }
      await completeSessionLogin(data);
    } catch (err: any) {
      message(err?.message || err || t("login.pureLoginFail"), {
        type: "error",
      });
    } finally {
      loading.value = false;
    }
  });
};

const immediateDebounce: any = debounce(
  (formRef) => onLogin(formRef),
  1000,
  true,
);

useEventListener(document, "keydown", ({ code }) => {
  if (
    currentPage.value === 0 &&
    !twoFactorChallenge.value &&
    ["Enter", "NumpadEnter"].includes(code) &&
    !disabled.value &&
    !loading.value
  )
    immediateDebounce(ruleFormRef.value);
});
</script>

<template>
  <div class="select-none">
    <img :src="bg" class="wave" />
    <div class="flex-c absolute right-5 top-3">
      <!-- 主题 -->
      <el-switch
        v-model="dataTheme"
        inline-prompt
        :active-icon="dayIcon"
        :inactive-icon="darkIcon"
        @change="dataThemeChange"
      />
      <!-- 国际化 -->
      <el-dropdown trigger="click">
        <globalization
          class="hover:text-primary hover:bg-transparent! size-5 ml-1.5 cursor-pointer outline-hidden duration-300"
        />
        <template #dropdown>
          <el-dropdown-menu class="translation">
            <el-dropdown-item
              :style="getDropdownItemStyle(locale, 'zh')"
              :class="['dark:text-white!', getDropdownItemClass(locale, 'zh')]"
              @click="translationCh"
            >
              <IconifyIconOffline
                v-show="locale === 'zh'"
                class="check-zh"
                :icon="Check"
              />
              简体中文
            </el-dropdown-item>
            <el-dropdown-item
              :style="getDropdownItemStyle(locale, 'zh-TW')"
              :class="[
                'dark:text-white!',
                getDropdownItemClass(locale, 'zh-TW'),
              ]"
              @click="translationTw"
            >
              <IconifyIconOffline
                v-show="locale === 'zh-TW'"
                class="check-zh"
                :icon="Check"
              />
              繁體中文
            </el-dropdown-item>
            <el-dropdown-item
              :style="getDropdownItemStyle(locale, 'en')"
              :class="['dark:text-white!', getDropdownItemClass(locale, 'en')]"
              @click="translationEn"
            >
              <span v-show="locale === 'en'" class="check-en">
                <IconifyIconOffline :icon="Check" />
              </span>
              English
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
    <div class="login-container">
      <div class="img">
        <component :is="toRaw(illustration)" />
      </div>
      <div class="login-box">
        <div class="login-form">
          <avatar class="avatar" />
          <Motion>
            <h2 class="outline-hidden">
              <TypeIt
                :options="{ strings: [title], cursor: false, speed: 100 }"
              />
            </h2>
          </Motion>

          <LoginTwoFactor
            v-if="currentPage === 0 && twoFactorChallenge"
            :username="ruleForm.username"
            :challenge="twoFactorChallenge"
            @verified="completeSessionLogin"
            @back="handleBackToPasswordLogin"
          />
          <el-form
            v-else-if="currentPage === 0"
            ref="ruleFormRef"
            :model="ruleForm"
            :rules="loginRules"
            size="large"
          >
            <Motion :delay="100">
              <el-form-item
                :rules="[
                  {
                    required: true,
                    message: transformI18n($t('login.pureUsernameReg')),
                    trigger: 'blur',
                  },
                ]"
                prop="username"
              >
                <el-input
                  v-model="ruleForm.username"
                  clearable
                  autocomplete="username"
                  spellcheck="false"
                  autocapitalize="off"
                  autocorrect="off"
                  :placeholder="t('login.pureUsername')"
                  :prefix-icon="useRenderIcon(User)"
                />
              </el-form-item>
            </Motion>

            <Motion :delay="150">
              <el-form-item prop="password">
                <el-input
                  v-model="ruleForm.password"
                  clearable
                  show-password
                  autocomplete="current-password"
                  :placeholder="t('login.purePassword')"
                  :prefix-icon="useRenderIcon(Lock)"
                />
              </el-form-item>
            </Motion>

            <Motion :delay="200">
              <el-form-item>
                <el-button
                  class="w-full"
                  size="default"
                  type="primary"
                  :loading="loading"
                  :disabled="disabled"
                  @click="onLogin(ruleFormRef)"
                >
                  {{ t("login.pureLogin") }}
                </el-button>
              </el-form-item>
            </Motion>

            <Motion :delay="250">
              <el-form-item>
                <el-button
                  class="w-full"
                  size="default"
                  @click="useUserStoreHook().SET_CURRENTPAGE(3)"
                >
                  {{ t("login.pureRegister") }}
                </el-button>
              </el-form-item>
            </Motion>
          </el-form>
          <!-- 注册 -->
          <LoginRegist v-if="currentPage === 3" />
        </div>
      </div>
    </div>
    <div
      class="w-full flex-c absolute bottom-3 text-sm text-[rgba(0,0,0,0.6)] dark:text-[rgba(220,220,242,0.8)]"
    >
      Copyright © 2026-present
      <a
        class="hover:text-primary!"
        href="https://github.com/pure-admin"
        target="_blank"
        rel="noopener noreferrer"
      >
        &nbsp;{{ title }}
      </a>
    </div>
  </div>
</template>

<style scoped>
@import url("@/style/login.css");
</style>

<style lang="scss" scoped>
:deep(.el-input-group__append, .el-input-group__prepend) {
  padding: 0;
}

.translation {
  :deep(.el-dropdown-menu__item) {
    padding: 5px 40px;
  }

  .check-zh {
    position: absolute;
    left: 20px;
  }

  .check-en {
    position: absolute;
    left: 20px;
  }
}
</style>
