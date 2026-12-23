<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import ReCol from "@/components/ReCol";
import { formRules } from "./utils/rule";
import { FormProps } from "./utils/types";
import { transformI18n } from "@/plugins/i18n";
import { IconSelect } from "@/components/ReIcon";
import Segmented from "@/components/ReSegmented";
import ReAnimateSelector from "@/components/ReAnimateSelector";
import { usePublicHooks } from "../hooks";
import {
  collectExistingRouteNames,
  deriveRouteName,
  ensureUniqueRouteName,
} from "./utils/route-name";
import {
  menuTypeOptions,
  showLinkOptions,
  fixedTagOptions,
  keepAliveOptions,
  hiddenTagOptions,
  showParentOptions,
} from "./utils/enums";

const props = withDefaults(defineProps<FormProps>(), {
  formInline: () => ({
    menuType: 0,
    higherMenuOptions: [],
    parentId: 0,
    title: "",
    name: "",
    path: "",
    component: "",
    rank: 99,
    redirect: "",
    icon: "",
    extraIcon: "",
    enterTransition: "",
    leaveTransition: "",
    activePath: "",
    auths: "",
    keepAlive: false,
    hiddenTag: false,
    fixedTag: false,
    showLink: true,
    showParent: false,
    status: 1,
  }),
});

const { t } = useI18n();
const ruleFormRef = ref();
const newFormInline = ref(props.formInline);
const { switchStyle } = usePublicHooks();
const existingRouteNames = computed(() =>
  collectExistingRouteNames(newFormInline.value.higherMenuOptions),
);

function localizeHigherMenuOptions(options: any[] = []) {
  return options.map((item) => ({
    ...item,
    title: transformI18n(item.title),
    children: item.children
      ? localizeHigherMenuOptions(item.children)
      : undefined,
  }));
}

const localizedHigherMenuOptions = computed(() =>
  localizeHigherMenuOptions(newFormInline.value.higherMenuOptions),
);
const isNameManuallyEdited = ref(Boolean(newFormInline.value.name?.trim()));

function syncAutoRouteName() {
  if (newFormInline.value.menuType === 1 || isNameManuallyEdited.value) return;
  const generated = deriveRouteName({
    path: newFormInline.value.path,
    component: newFormInline.value.component,
    title: newFormInline.value.title,
  });
  newFormInline.value.name = ensureUniqueRouteName(
    generated,
    existingRouteNames.value,
  );
}

function handleNameInput(value: string) {
  isNameManuallyEdited.value = Boolean(value.trim());
}

function handleNameClear() {
  isNameManuallyEdited.value = false;
}

function handleParentChange(value: number | null | undefined) {
  newFormInline.value.parentId = value ?? 0;
}

syncAutoRouteName();

watch(
  [
    () => newFormInline.value.path,
    () => newFormInline.value.component,
    () => newFormInline.value.title,
    () => newFormInline.value.menuType,
  ],
  () => {
    syncAutoRouteName();
  },
);

watch(
  () => newFormInline.value.menuType,
  () => {
    ruleFormRef.value?.clearValidate();
  },
);

function getRef() {
  return ruleFormRef.value;
}

defineExpose({ getRef });
</script>

<template>
  <el-form
    ref="ruleFormRef"
    :model="newFormInline"
    :rules="formRules"
    label-width="auto"
  >
    <el-row :gutter="30">
      <re-col>
        <el-form-item :label="t('systemMenu.menuType')">
          <Segmented
            v-model="newFormInline.menuType"
            :options="menuTypeOptions"
          />
        </el-form-item>
      </re-col>

      <re-col>
        <el-form-item :label="t('systemMenu.parentMenu')">
          <el-cascader
            v-model="newFormInline.parentId"
            class="w-full"
            :options="localizedHigherMenuOptions"
            :props="{
              value: 'id',
              label: 'title',
              emitPath: false,
              checkStrictly: true,
            }"
            clearable
            filterable
            :placeholder="t('systemMenu.parentMenuPlaceholder')"
            @change="handleParentChange"
          >
            <template #default="{ node, data }">
              <span>{{ transformI18n(data.title) }}</span>
              <span v-if="!node.isLeaf"> ({{ data.children.length }}) </span>
            </template>
          </el-cascader>
        </el-form-item>
      </re-col>

      <re-col :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('systemMenu.menuName')" prop="title">
          <el-input
            v-model="newFormInline.title"
            clearable
            :placeholder="t('systemMenu.menuNamePlaceholder')"
          />
        </el-form-item>
      </re-col>
      <re-col v-if="newFormInline.menuType != 1" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('systemMenu.routeName')" prop="name">
          <el-input
            v-model="newFormInline.name"
            clearable
            :placeholder="t('systemMenu.routeNamePlaceholder')"
            @input="handleNameInput"
            @clear="handleNameClear"
          />
        </el-form-item>
      </re-col>

      <re-col v-if="newFormInline.menuType != 1" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('systemMenu.routePath')" prop="path">
          <el-input
            v-model="newFormInline.path"
            clearable
            :placeholder="t('systemMenu.routePathPlaceholder')"
          />
        </el-form-item>
      </re-col>
      <re-col
        v-show="newFormInline.menuType == 0"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemMenu.componentPath')">
          <el-input
            v-model="newFormInline.component"
            clearable
            :placeholder="t('systemMenu.componentPathPlaceholder')"
          />
        </el-form-item>
      </re-col>

      <re-col :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('systemMenu.rank')">
          <el-input-number
            v-model="newFormInline.rank"
            class="w-full!"
            :min="0"
            :max="9999"
            controls-position="right"
          />
        </el-form-item>
      </re-col>
      <re-col
        v-show="newFormInline.menuType == 0"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemMenu.redirect')">
          <el-input
            v-model="newFormInline.redirect"
            clearable
            :placeholder="t('systemMenu.redirectPlaceholder')"
          />
        </el-form-item>
      </re-col>

      <re-col
        v-show="newFormInline.menuType != 1"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemMenu.menuIcon')">
          <IconSelect v-model="newFormInline.icon" class="w-full" />
        </el-form-item>
      </re-col>
      <re-col
        v-show="newFormInline.menuType != 1"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemMenu.extraIcon')">
          <el-input
            v-model="newFormInline.extraIcon"
            clearable
            :placeholder="t('systemMenu.extraIconPlaceholder')"
          />
        </el-form-item>
      </re-col>

      <re-col
        v-show="newFormInline.menuType == 0"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemMenu.enterTransition')">
          <ReAnimateSelector
            v-model="newFormInline.enterTransition"
            :placeholder="t('systemMenu.enterTransitionPlaceholder')"
          />
        </el-form-item>
      </re-col>
      <re-col
        v-show="newFormInline.menuType == 0"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemMenu.leaveTransition')">
          <ReAnimateSelector
            v-model="newFormInline.leaveTransition"
            :placeholder="t('systemMenu.leaveTransitionPlaceholder')"
          />
        </el-form-item>
      </re-col>

      <re-col
        v-show="newFormInline.menuType == 0"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemMenu.activePath')">
          <el-input
            v-model="newFormInline.activePath"
            clearable
            :placeholder="t('systemMenu.activePathPlaceholder')"
          />
        </el-form-item>
      </re-col>
      <re-col v-if="newFormInline.menuType == 1" :value="12" :xs="24" :sm="24">
        <!-- 按钮级别权限设置 -->
        <el-form-item :label="t('systemMenu.auths')" prop="auths">
          <el-input
            v-model="newFormInline.auths"
            clearable
            :placeholder="t('systemMenu.authsPlaceholder')"
          />
        </el-form-item>
      </re-col>
      <re-col
        v-show="newFormInline.menuType != 1"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemMenu.showInMenu')">
          <Segmented
            :modelValue="newFormInline.showLink ? 0 : 1"
            :options="showLinkOptions"
            @change="
              ({ option: { value } }) => {
                newFormInline.showLink = value;
              }
            "
          />
        </el-form-item>
      </re-col>
      <re-col
        v-show="newFormInline.menuType != 1"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemMenu.showParent')">
          <Segmented
            :modelValue="newFormInline.showParent ? 0 : 1"
            :options="showParentOptions"
            @change="
              ({ option: { value } }) => {
                newFormInline.showParent = value;
              }
            "
          />
        </el-form-item>
      </re-col>

      <re-col
        v-show="newFormInline.menuType == 0"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemMenu.keepAlive')">
          <Segmented
            :modelValue="newFormInline.keepAlive ? 0 : 1"
            :options="keepAliveOptions"
            @change="
              ({ option: { value } }) => {
                newFormInline.keepAlive = value;
              }
            "
          />
        </el-form-item>
      </re-col>

      <re-col
        v-show="newFormInline.menuType == 0"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemMenu.tabTag')">
          <Segmented
            :modelValue="newFormInline.hiddenTag ? 1 : 0"
            :options="hiddenTagOptions"
            @change="
              ({ option: { value } }) => {
                newFormInline.hiddenTag = value;
              }
            "
          />
        </el-form-item>
      </re-col>
      <re-col
        v-show="newFormInline.menuType == 0"
        :value="12"
        :xs="24"
        :sm="24"
      >
        <el-form-item :label="t('systemMenu.fixedTag')">
          <Segmented
            :modelValue="newFormInline.fixedTag ? 0 : 1"
            :options="fixedTagOptions"
            @change="
              ({ option: { value } }) => {
                newFormInline.fixedTag = value;
              }
            "
          />
        </el-form-item>
      </re-col>
      <re-col :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('systemMenu.menuStatus')">
          <el-switch
            v-model="newFormInline.status"
            inline-prompt
            :active-value="1"
            :inactive-value="0"
            :active-text="t('common.enabled')"
            :inactive-text="t('common.disabled')"
            :style="switchStyle"
          />
        </el-form-item>
      </re-col>
    </el-row>
  </el-form>
</template>
