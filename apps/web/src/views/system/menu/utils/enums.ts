import { computed } from "vue";
import { $t, transformI18n } from "@/plugins/i18n";
import type { OptionsType } from "@/components/ReSegmented";

const menuTypeOptions = computed<Array<OptionsType>>(() => [
  {
    label: transformI18n($t("systemMenu.typeMenu")),
    value: 0,
  },
  {
    label: transformI18n($t("systemMenu.typeButton")),
    value: 1,
  },
]);

const showLinkOptions = computed<Array<OptionsType>>(() => [
  {
    label: transformI18n($t("systemMenu.optShow")),
    tip: transformI18n($t("systemMenu.optShowTip")),
    value: true,
  },
  {
    label: transformI18n($t("systemMenu.optHide")),
    tip: transformI18n($t("systemMenu.optHideTip")),
    value: false,
  },
]);

const fixedTagOptions = computed<Array<OptionsType>>(() => [
  {
    label: transformI18n($t("systemMenu.optFixed")),
    tip: transformI18n($t("systemMenu.optFixedTip")),
    value: true,
  },
  {
    label: transformI18n($t("systemMenu.optUnfixed")),
    tip: transformI18n($t("systemMenu.optUnfixedTip")),
    value: false,
  },
]);

const keepAliveOptions = computed<Array<OptionsType>>(() => [
  {
    label: transformI18n($t("systemMenu.optCache")),
    tip: transformI18n($t("systemMenu.optCacheTip")),
    value: true,
  },
  {
    label: transformI18n($t("systemMenu.optNoCache")),
    tip: transformI18n($t("systemMenu.optNoCacheTip")),
    value: false,
  },
]);

const hiddenTagOptions = computed<Array<OptionsType>>(() => [
  {
    label: transformI18n($t("systemMenu.optAllow")),
    tip: transformI18n($t("systemMenu.optAllowTip")),
    value: false,
  },
  {
    label: transformI18n($t("systemMenu.optForbid")),
    tip: transformI18n($t("systemMenu.optForbidTip")),
    value: true,
  },
]);

const showParentOptions = computed<Array<OptionsType>>(() => [
  {
    label: transformI18n($t("systemMenu.optShow")),
    tip: transformI18n($t("systemMenu.optShowParentTip")),
    value: true,
  },
  {
    label: transformI18n($t("systemMenu.optHide")),
    tip: transformI18n($t("systemMenu.optHideParentTip")),
    value: false,
  },
]);

export {
  menuTypeOptions,
  showLinkOptions,
  fixedTagOptions,
  keepAliveOptions,
  hiddenTagOptions,
  showParentOptions,
};
