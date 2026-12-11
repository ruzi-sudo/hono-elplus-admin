import type { OptionsType } from "@/components/ReSegmented";
import { computed } from "vue";
import { i18n } from "@/plugins/i18n";
const t = i18n.global.t;

const menuTypeOptions = computed<Array<OptionsType>>(() => [
  {
    label: t("system.menu.menu"),
    value: 0
  },
  {
    label: t("system.menu.button"),
    value: 1
  }
]);

const showLinkOptions = computed<Array<OptionsType>>(() => [
  {
    label: t("system.common.show"),
    tip: t("system.menu.showTip"),
    value: true
  },
  {
    label: t("system.common.hide"),
    tip: t("system.menu.hideTip"),
    value: false
  }
]);

const fixedTagOptions = computed<Array<OptionsType>>(() => [
  {
    label: t("system.menu.pin"),
    tip: t("system.menu.pinTip"),
    value: true
  },
  {
    label: t("system.menu.unpin"),
    tip: t("system.menu.unpinTip"),
    value: false
  }
]);

const keepAliveOptions = computed<Array<OptionsType>>(() => [
  {
    label: t("system.menu.cache"),
    tip: t("system.menu.cacheTip"),
    value: true
  },
  {
    label: t("system.menu.noCache"),
    tip: t("system.menu.noCacheTip"),
    value: false
  }
]);

const hiddenTagOptions = computed<Array<OptionsType>>(() => [
  {
    label: t("system.menu.allow"),
    tip: t("system.menu.allowTagTip"),
    value: false
  },
  {
    label: t("system.menu.deny"),
    tip: t("system.menu.denyTagTip"),
    value: true
  }
]);

const showParentOptions = computed<Array<OptionsType>>(() => [
  {
    label: t("system.common.show"),
    tip: t("system.menu.showParentTip"),
    value: true
  },
  {
    label: t("system.common.hide"),
    tip: t("system.menu.hideParentTip"),
    value: false
  }
]);

export {
  menuTypeOptions,
  showLinkOptions,
  fixedTagOptions,
  keepAliveOptions,
  hiddenTagOptions,
  showParentOptions
};
