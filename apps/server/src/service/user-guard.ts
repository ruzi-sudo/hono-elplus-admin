export type UserManagementAction =
  | "update"
  | "disable"
  | "delete"
  | "reset-password"
  | "reset-2fa";

export interface UserManagementGuardInput {
  actorUserId: number;
  actorIsAdmin: boolean;
  targetUserId: number;
  targetRoleCode: string | null;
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
  const targetIsAdmin = input.targetRoleCode === "admin";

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
    (input.action === "reset-password" || input.action === "reset-2fa") &&
    input.actorUserId === input.targetUserId
  ) {
    return {
      allowed: false,
      message:
        input.action === "reset-2fa"
          ? "Use account profile settings to manage your own two-factor authentication"
          : "Use account profile settings to change your own password",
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

export function selectStrictlyLowerRoleIds(
  roles: ReadonlyArray<{ id: number; code: string }>,
  actorPageIds: ReadonlySet<number>,
  actorApiPermissionIds: ReadonlySet<number>,
  rolePageIdsByRole: ReadonlyMap<number, ReadonlyArray<number>>,
  roleApiPermissionIdsByRole: ReadonlyMap<number, ReadonlyArray<number>>,
): number[] {
  return roles
    .filter((role) => {
      if (role.code === "admin") return false;
      const rolePages = rolePageIdsByRole.get(role.id) ?? [];
      if (rolePages.some((pageId) => !actorPageIds.has(pageId))) return false;
      const roleApis = roleApiPermissionIdsByRole.get(role.id) ?? [];
      if (roleApis.some((apiId) => !actorApiPermissionIds.has(apiId))) {
        return false;
      }
      const rolePageSet = new Set(rolePages);
      const roleApiSet = new Set(roleApis);
      const actorHasStrictlyMorePages = [...actorPageIds].some(
        (pageId) => !rolePageSet.has(pageId),
      );
      const actorHasStrictlyMoreApis = [...actorApiPermissionIds].some(
        (apiId) => !roleApiSet.has(apiId),
      );
      return actorHasStrictlyMorePages || actorHasStrictlyMoreApis;
    })
    .map((role) => role.id);
}
