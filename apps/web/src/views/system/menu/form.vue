<script setup lang="ts">
import { useI18n } from "vue-i18n";
import { computed, ref, watch } from "vue";
import ReCol from "@/components/ReCol";
import { formRules } from "./utils/rule";
import { FormProps } from "./utils/types";
import { transformI18n } from "@/plugins/i18n";
import { IconSelect } from "@/components/ReIcon";
import Segmented from "@/components/ReSegmented";
import ReAnimateSelector from "@/components/ReAnimateSelector";
import { usePublicHooks } from "../hooks";
import {
  menuTypeOptions,
  showLinkOptions,
  fixedTagOptions,
  keepAliveOptions,
  hiddenTagOptions,
  showParentOptions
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
    status: 1
  })
});

const ruleFormRef = ref();
const { t, locale } = useI18n();
watch(locale, () => ruleFormRef.value?.clearValidate());
const newFormInline = ref(props.formInline);
const higherMenuOptions = computed(() => {
  const translate = (items: Record<string, unknown>[]) =>
    items.map(item => ({
      ...item,
      title: transformI18n(item.title),
      children: Array.isArray(item.children) ? translate(item.children) : undefined
    }));
  return translate(newFormInline.value.higherMenuOptions ?? []);
});
const { switchStyle } = usePublicHooks();

function getRef() {
  return ruleFormRef.value;
}

defineExpose({ getRef });
</script>

<template>
  <el-form ref="ruleFormRef" :model="newFormInline" :rules="formRules" label-width="auto">
    <el-row :gutter="30">
      <re-col>
        <el-form-item :label="t('system.menu.type')">
          <Segmented v-model="newFormInline.menuType" :options="menuTypeOptions" />
        </el-form-item>
      </re-col>

      <re-col>
        <el-form-item :label="t('system.menu.parent')">
          <el-cascader
            v-model="newFormInline.parentId"
            class="w-full"
            :options="higherMenuOptions"
            :props="{
              value: 'id',
              label: 'title',
              emitPath: false,
              checkStrictly: true
            }"
            clearable
            filterable
            :placeholder="t('system.menu.selectParent')"
          >
            <template #default="{ node, data }">
              <span>{{ transformI18n(data.title) }}</span>
              <span v-if="!node.isLeaf"> ({{ data.children.length }}) </span>
            </template>
          </el-cascader>
        </el-form-item>
      </re-col>

      <re-col :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.name')" prop="title">
          <el-input
            v-model="newFormInline.title"
            clearable
            :placeholder="t('system.menu.enterName')"
          />
        </el-form-item>
      </re-col>
      <re-col v-if="newFormInline.menuType != 1" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.routeName')" prop="name">
          <el-input
            v-model="newFormInline.name"
            clearable
            :placeholder="t('system.menu.enterRouteName')"
          />
        </el-form-item>
      </re-col>

      <re-col v-if="newFormInline.menuType != 1" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.routePath')" prop="path">
          <el-input
            v-model="newFormInline.path"
            clearable
            :placeholder="t('system.menu.enterRoutePath')"
          />
        </el-form-item>
      </re-col>
      <re-col v-show="newFormInline.menuType == 0" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.component')">
          <el-input
            v-model="newFormInline.component"
            clearable
            :placeholder="t('system.menu.enterComponent')"
          />
        </el-form-item>
      </re-col>

      <re-col :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.common.sort')">
          <el-input-number
            v-model="newFormInline.rank"
            class="w-full!"
            :min="1"
            :max="9999"
            controls-position="right"
          />
        </el-form-item>
      </re-col>
      <re-col v-show="newFormInline.menuType == 0" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.redirect')">
          <el-input
            v-model="newFormInline.redirect"
            clearable
            :placeholder="t('system.menu.enterRedirect')"
          />
        </el-form-item>
      </re-col>

      <re-col v-show="newFormInline.menuType != 1" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.icon')">
          <IconSelect v-model="newFormInline.icon" class="w-full" />
        </el-form-item>
      </re-col>
      <re-col v-show="newFormInline.menuType != 1" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.extraIcon')">
          <el-input
            v-model="newFormInline.extraIcon"
            clearable
            :placeholder="t('system.menu.enterExtraIcon')"
          />
        </el-form-item>
      </re-col>

      <re-col v-show="newFormInline.menuType == 0" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.enterAnimation')">
          <ReAnimateSelector
            v-model="newFormInline.enterTransition"
            :placeholder="t('system.menu.selectEnterAnimation')"
          />
        </el-form-item>
      </re-col>
      <re-col v-show="newFormInline.menuType == 0" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.leaveAnimation')">
          <ReAnimateSelector
            v-model="newFormInline.leaveTransition"
            :placeholder="t('system.menu.selectLeaveAnimation')"
          />
        </el-form-item>
      </re-col>

      <re-col v-show="newFormInline.menuType == 0" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.activeMenu')">
          <el-input
            v-model="newFormInline.activePath"
            clearable
            :placeholder="t('system.menu.enterActiveMenu')"
          />
        </el-form-item>
      </re-col>
      <re-col v-if="newFormInline.menuType == 1" :value="12" :xs="24" :sm="24">
        <!-- 按钮级别权限设置 -->
        <el-form-item :label="t('system.menu.permission')" prop="auths">
          <el-input
            v-model="newFormInline.auths"
            clearable
            :placeholder="t('system.menu.enterPermission')"
          />
        </el-form-item>
      </re-col>
      <re-col v-show="newFormInline.menuType != 1" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.menu')">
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
      <re-col v-show="newFormInline.menuType != 1" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.parent')">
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

      <re-col v-show="newFormInline.menuType == 0" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.cachePage')">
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

      <re-col v-show="newFormInline.menuType == 0" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.tab')">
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
      <re-col v-show="newFormInline.menuType == 0" :value="12" :xs="24" :sm="24">
        <el-form-item :label="t('system.menu.pinnedTab')">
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
        <el-form-item :label="t('system.common.status')">
          <el-switch
            v-model="newFormInline.status"
            inline-prompt
            :active-value="1"
            :inactive-value="0"
            :active-text="t('system.common.enable')"
            :inactive-text="t('system.common.disable')"
            :style="switchStyle"
          />
        </el-form-item>
      </re-col>
    </el-row>
  </el-form>
</template>
