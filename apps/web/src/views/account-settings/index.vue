<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { getMine } from "@/api/user";
import { useRoute, useRouter } from "vue-router";
import { ReText } from "@/components/ReText";
import Profile from "./components/Profile.vue";
import TwoFactor from "./components/TwoFactor.vue";
import { computed, ref, onMounted, onBeforeMount } from "vue";
import { useGlobal, deviceDetection } from "@pureadmin/utils";
import { useUserStoreHook } from "@/store/modules/user";
import { useDataThemeChange } from "@/layout/hooks/useDataThemeChange";
import LaySidebarTopCollapse from "@/layout/components/lay-sidebar/components/SidebarTopCollapse.vue";

import leftLine from "~icons/ri/arrow-left-s-line";
import ProfileIcon from "~icons/ri/user-3-line";
import ShieldKeyholeIcon from "~icons/ri/shield-keyhole-line";

defineOptions({
  name: "AccountSettings",
});

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const isOpen = ref(deviceDetection() ? false : true);
const { $storage } = useGlobal<GlobalPropertiesApi>();
onBeforeMount(() => {
  useDataThemeChange().dataThemeChange($storage.layout?.themeMode);
});

const userInfo = ref({
  username: "",
});
const displayUsername = computed(
  () => useUserStoreHook().username || userInfo.value.username,
);
const panes = computed(() => [
  {
    key: "profile",
    label: t("accountSettings.profile"),
    icon: ProfileIcon,
    component: Profile,
  },
  {
    key: "twoFactor",
    label: t("accountSettings.twoFactor"),
    icon: ShieldKeyholeIcon,
    component: TwoFactor,
  },
]);
const witchPane = ref(
  route.query.tab === "twoFactor" ? "twoFactor" : "profile",
);
const activePaneComponent = computed(
  () => panes.value.find((item) => item.key === witchPane.value)?.component ?? Profile,
);

onMounted(async () => {
  try {
    const { data } = await getMine();
    if (data) {
      userInfo.value = data;
    }
  } catch {
    /* ignore initial load errors handled in Profile */
  }
});
</script>

<template>
  <el-container class="h-full">
    <el-aside
      v-if="isOpen"
      class="pure-account-settings overflow-hidden px-2 dark:bg-(--el-bg-color)! border-r border-(--pure-border-color)"
      :width="deviceDetection() ? '180px' : '240px'"
    >
      <el-menu :default-active="witchPane" class="pure-account-settings-menu">
        <div
          class="h-12.5! text-(--pure-theme-menu-text) cursor-pointer text-sm transition-all duration-300 ease-in-out hover:scale-105 will-change-transform transform-gpu origin-center hover:text-base! hover:text-(--pure-theme-menu-title-hover)!"
          @click="router.go(-1)"
        >
          <div
            class="h-full flex items-center px-(--el-menu-base-level-padding)"
          >
            <IconifyIconOffline :icon="leftLine" />
            <span class="ml-2">{{ t("common.back") }}</span>
          </div>
        </div>
        <div class="flex items-center ml-8 my-4">
          <el-avatar :size="48">
            {{ Array.from(displayUsername.trim() || "?")[0].toUpperCase() }}
          </el-avatar>
          <div class="ml-4 flex flex-col max-w-32.5">
            <ReText class="font-bold self-baseline!">
              {{ displayUsername }}
            </ReText>
          </div>
        </div>
        <el-menu-item
          v-for="item in panes"
          :key="item.key"
          :index="item.key"
          @click="
            () => {
              witchPane = item.key;
              if (deviceDetection()) {
                isOpen = !isOpen;
              }
            }
          "
        >
          <div class="flex items-center z-10">
            <el-icon><IconifyIconOffline :icon="item.icon" /></el-icon>
            <span>{{ item.label }}</span>
          </div>
        </el-menu-item>
      </el-menu>
    </el-aside>
    <el-main>
      <LaySidebarTopCollapse
        v-if="deviceDetection()"
        class="px-0"
        :is-active="isOpen"
        @toggleClick="isOpen = !isOpen"
      />
      <component
        :is="activePaneComponent"
        :class="[!deviceDetection() && 'ml-30']"
      />
    </el-main>
  </el-container>
</template>

<style lang="scss">
.pure-account-settings {
  background: var(--pure-theme-menu-bg) !important;
}

.pure-account-settings-menu {
  background-color: transparent;
  border: none;

  .el-menu-item {
    height: 48px !important;
    color: var(--pure-theme-menu-text);
    background-color: transparent !important;
    transition: color 0.2s;

    &:hover {
      color: var(--pure-theme-menu-title-hover) !important;
    }

    &.is-active {
      color: #fff !important;

      &:hover {
        color: #fff !important;
      }

      &::before {
        position: absolute;
        inset: 0 8px;
        clear: both;
        margin: 4px 0;
        content: "";
        background: var(--el-color-primary);
        border-radius: 3px;
      }
    }
  }
}
</style>

<style lang="scss" scoped>
body[layout] {
  .el-menu--vertical .is-active {
    color: #fff !important;
    transition: color 0.2s;

    &:hover {
      color: #fff !important;
    }
  }
}
</style>
