import type { CreateMenuRequest } from "@/api/system/schema";
import type { FormItemProps } from "./types";

/** Build the transport payload without dialog-only fields or boolean switch values. */
export function menuPayload(form: FormItemProps): CreateMenuRequest {
  return {
    menuType: form.menuType,
    parentId: form.parentId,
    title: form.title,
    name: form.name,
    path: form.path,
    component: form.component,
    rank: form.rank,
    redirect: form.redirect,
    icon: form.icon,
    extraIcon: form.extraIcon,
    enterTransition: form.enterTransition,
    leaveTransition: form.leaveTransition,
    activePath: form.activePath,
    auths: form.auths,
    keepAlive: Number(form.keepAlive),
    hiddenTag: Number(form.hiddenTag),
    fixedTag: Number(form.fixedTag),
    showLink: Number(form.showLink),
    showParent: Number(form.showParent),
    status: form.status
  };
}
