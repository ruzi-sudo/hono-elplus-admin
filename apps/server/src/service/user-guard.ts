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
    return {
      allowed: false,
      message: "Built-in administrator account cannot be deleted",
    };
  }

  if (
    (input.action === "delete" || input.action === "disable") &&
    input.actorUserId === input.targetUserId
  ) {
    return {
      allowed: false,
      message:
        input.action === "delete"
          ? "Cannot delete the current signed-in account"
          : "Cannot disable the current signed-in account",
    };
  }

  if (
    input.action === "reset-password" &&
    input.actorUserId === input.targetUserId
  ) {
    return {
      allowed: false,
      message: "Use account profile settings to change your own password",
    };
  }

  if (input.actorIsAdmin) {
    return { allowed: true };
  }

  if (targetIsAdmin) {
    return {
      allowed: false,
      message: "Cannot manage an administrator account",
    };
  }

  if (input.targetPageIds.some((pageId) => !input.actorPageIds.has(pageId))) {
    return {
      allowed: false,
      message: "Cannot manage a user with broader permissions",
    };
  }

  if (
    input.targetApiPermissionIds.some(
      (apiPermissionId) => !input.actorApiPermissionIds.has(apiPermissionId),
    )
  ) {
    return {
      allowed: false,
      message: "Cannot manage a user with broader permissions",
    };
  }

  if (input.actorUserId !== input.targetUserId) {
    const targetPageSet = new Set(input.targetPageIds);
    const targetApiSet = new Set(input.targetApiPermissionIds);
    const actorHasStrictlyMorePages = [...input.actorPageIds].some(
      (pageId) => !targetPageSet.has(pageId),
    );
    const actorHasStrictlyMoreApis = [...input.actorApiPermissionIds].some(
      (apiId) => !targetApiSet.has(apiId),
    );
    if (!actorHasStrictlyMorePages && !actorHasStrictlyMoreApis) {
      return {
        allowed: false,
        message: "Cannot manage a user with equal or broader permissions",
      };
    }
  }

  return { allowed: true };
}
