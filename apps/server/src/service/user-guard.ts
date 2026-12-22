export type UserManagementAction =
  | "update"
  | "disable"
  | "delete"
  | "reset-password";

export interface UserManagementGuardInput {
  actorUserId: number;
  actorIsAdmin: boolean;
  targetUserId: number;
  targetRoleCodes: readonly string[];
  targetPageIds: readonly number[];
  actorPageIds: ReadonlySet<number>;
  targetApiPermissionIds: readonly number[];
  actorApiPermissionIds: ReadonlySet<number>;
  action: UserManagementAction;
}

export interface UserManagementGuardResult {
  allowed: boolean;
  message?: string;
}

export function evaluateUserManagementGuard(
  input: UserManagementGuardInput,
): UserManagementGuardResult {
  const targetIsAdmin = input.targetRoleCodes.includes("admin");

  if (input.action === "delete" && targetIsAdmin) {
    return { allowed: false, message: "系统超级管理员账号不允许删除" };
  }

  if (
    (input.action === "delete" || input.action === "disable") &&
    input.actorUserId === input.targetUserId
  ) {
    return {
      allowed: false,
      message:
        input.action === "delete"
          ? "不能删除当前登录账号"
          : "不能停用当前登录账号",
    };
  }

  if (input.actorIsAdmin) {
    return { allowed: true };
  }

  if (targetIsAdmin) {
    return { allowed: false, message: "无权操作超级管理员账号" };
  }

  if (input.targetPageIds.some((pageId) => !input.actorPageIds.has(pageId))) {
    return { allowed: false, message: "无权操作权限高于自身的用户" };
  }

  if (
    input.targetApiPermissionIds.some(
      (apiPermissionId) => !input.actorApiPermissionIds.has(apiPermissionId),
    )
  ) {
    return { allowed: false, message: "无权操作权限高于自身的用户" };
  }

  return { allowed: true };
}
