import { http } from "@/utils/http";
import type {
  ApiPermission,
  ApiPermissionDefinition,
  ApiPermissionRolesResult,
  BatchUserRequest,
  CreateMenuRequest,
  CreateRoleRequest,
  CreateUserRequest,
  IdResult,
  LoginLog,
  MenuItem,
  MonitorListQuery,
  OnlineUser,
  ReorderMenusRequest,
  ResetUserPasswordRequest,
  Result,
  ResultTable,
  RoleApiPermissionResult,
  RoleListItem,
  RoleListQuery,
  RoleMenuItem,
  RoleMenuPermissionResult,
  RoleMenuRequest,
  RoleOption,
  RolePermissionRequest,
  SystemLog,
  SystemLogDetailResult,
  UpdateMenuRequest,
  UpdateRoleRequest,
  UpdateUserRequest,
  UserIdRequest,
  UserListItem,
  UserListQuery,
} from "./schema";

function compactQueryParams(
  query?: Record<string, unknown>,
): Record<string, string | number | boolean> | undefined {
  if (!query) return undefined;
  const params: Record<string, string | number | boolean> = {};
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value)) {
      const joined = value
        .map((item) => String(item).trim())
        .filter(Boolean)
        .join(",");
      if (joined) params[key] = joined;
      continue;
    }
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      params[key] = value;
    }
  }
  return params;
}

/** 获取系统管理-用户管理列表 */
export const getUserList = (query?: UserListQuery) => {
  return http.request<ResultTable<UserListItem>>("get", "/api/v1/users", {
    params: compactQueryParams(query),
  });
};

/** 新增用户 */
export const createUser = (data: CreateUserRequest) => {
  return http.request<IdResult>("post", "/api/v1/users", { data });
};

/** 修改用户 */
export const updateUser = ({ id, ...data }: UpdateUserRequest) => {
  return http.request<Result<UserListItem>>("patch", `/api/v1/users/${id}`, {
    data,
  });
};

/** 删除用户 */
export const deleteUser = ({ id }: UserIdRequest) => {
  return http.request<void>("delete", `/api/v1/users/${id}`);
};

/** 批量删除用户 */
export const batchDeleteUser = (data: BatchUserRequest) => {
  return http.request<void>("delete", "/api/v1/users", { data });
};

/** 重置密码 */
export const resetPassword = ({ id, password }: ResetUserPasswordRequest) => {
  return http.request<void>("put", `/api/v1/users/${id}/password`, {
    data: { password },
  });
};

/** 管理员重置用户 2FA */
export const resetUserTwoFactor = ({ id }: UserIdRequest) => {
  return http.request<void>("delete", `/api/v1/users/${id}/two-factor`);
};

/** 系统管理-用户管理-获取所有角色选项 */
export const getAllRoleList = () => {
  return http.request<Result<RoleOption[]>>("get", "/api/v1/roles/options");
};

/** 获取系统管理-角色管理列表 */
export const getRoleList = (query?: RoleListQuery) => {
  return http.request<ResultTable<RoleListItem>>("get", "/api/v1/roles", {
    params: compactQueryParams(query),
  });
};

/** 新增角色 */
export const createRole = (data: CreateRoleRequest) => {
  return http.request<IdResult>("post", "/api/v1/roles", { data });
};

/** 修改角色 */
export const updateRole = ({ id, ...data }: UpdateRoleRequest) => {
  return http.request<Result<RoleListItem>>("patch", `/api/v1/roles/${id}`, {
    data,
  });
};

/** 删除角色 */
export const deleteRole = ({ id }: UserIdRequest) => {
  return http.request<void>("delete", `/api/v1/roles/${id}`);
};

/** 保存角色菜单权限 */
export const saveRoleMenu = ({ id, ...data }: RoleMenuRequest) => {
  return http.request<void>("put", `/api/v1/roles/${id}/menus`, { data });
};

/** 获取角色菜单权限ID */
export const getRoleMenuIds = ({ id }: RolePermissionRequest) => {
  return http.request<RoleMenuPermissionResult>(
    "get",
    `/api/v1/roles/${id}/menus`,
  );
};

/** 获取接口权限目录 */
export const listApiPermissions = () => {
  return http.request<Result<ApiPermission[]>>(
    "get",
    "/api/v1/api-permissions",
  );
};

export const createApiPermission = (data: ApiPermissionDefinition) => {
  return http.request<IdResult>("post", "/api/v1/api-permissions", { data });
};

export const updateApiPermission = ({
  id,
  ...data
}: Partial<ApiPermissionDefinition> & { id: number }) => {
  return http.request<Result<Omit<ApiPermission, "assignable">>>(
    "patch",
    `/api/v1/api-permissions/${id}`,
    { data },
  );
};

/** 获取可配置接口权限的角色列表 */
export const listApiPermissionRoles = () => {
  return http.request<ApiPermissionRolesResult>(
    "get",
    "/api/v1/api-permissions/roles",
  );
};

/** 查询角色已分配的接口权限 */
export const getRoleApiPermissionIds = ({ id }: RolePermissionRequest) => {
  return http.request<RoleApiPermissionResult>(
    "get",
    `/api/v1/roles/${id}/api-permissions`,
  );
};

/** 保存角色接口权限 */
export const saveRoleApiPermissions = ({
  id,
  apiPermissionIds,
}: {
  id: number;
  apiPermissionIds: number[];
}) => {
  return http.request<void>("put", `/api/v1/roles/${id}/api-permissions`, {
    data: { apiPermissionIds },
  });
};

/** 获取系统管理-菜单管理列表 */
export const getMenuList = () => {
  return http.request<Result<MenuItem[]>>("get", "/api/v1/menus");
};

/** 新增菜单 */
export const createMenu = (data: CreateMenuRequest) => {
  return http.request<IdResult>("post", "/api/v1/menus", { data });
};

/** 修改菜单 */
export const updateMenu = ({ id, ...data }: UpdateMenuRequest) => {
  return http.request<Result<MenuItem>>("patch", `/api/v1/menus/${id}`, {
    data,
  });
};

/** 同级菜单排序 */
export const reorderMenus = (data: ReorderMenusRequest) => {
  return http.request<void>("put", "/api/v1/menus/order", { data });
};

/** 删除菜单 */
export const deleteMenu = ({ id }: UserIdRequest) => {
  return http.request<void>("delete", `/api/v1/menus/${id}`);
};

/** 获取系统监控-在线用户列表 */
export const getOnlineLogsList = (query?: MonitorListQuery) => {
  return http.request<ResultTable<OnlineUser>>("get", "/api/v1/online-users", {
    params: compactQueryParams(query),
  });
};

/** 获取系统监控-登录日志列表 */
export const getLoginLogsList = (query?: MonitorListQuery) => {
  return http.request<ResultTable<LoginLog>>("get", "/api/v1/login-logs", {
    params: compactQueryParams(query),
  });
};

/** 获取系统监控-系统日志列表 */
export const getSystemLogsList = (query?: MonitorListQuery) => {
  return http.request<ResultTable<SystemLog>>("get", "/api/v1/system-logs", {
    params: compactQueryParams(query),
  });
};

/** 获取系统监控-系统日志详情 */
export const getSystemLogsDetail = ({ id }: UserIdRequest) => {
  return http.request<SystemLogDetailResult>(
    "get",
    `/api/v1/system-logs/${id}`,
  );
};

/** 强退在线用户 */
export const forceOffline = ({ id }: UserIdRequest) => {
  return http.request<void>("delete", `/api/v1/online-users/${id}`);
};

/** 删除系统日志 */
export const deleteSystemLogs = (data: BatchUserRequest) => {
  return http.request<void>("delete", "/api/v1/system-logs/batch", { data });
};

/** 清空系统日志 */
export const clearSystemLogs = () => {
  return http.request<void>("delete", "/api/v1/system-logs");
};

/** 删除登录日志 */
export const deleteLoginLogs = (data: BatchUserRequest) => {
  return http.request<void>("delete", "/api/v1/login-logs/batch", { data });
};

/** 清空登录日志 */
export const clearLoginLogs = () => {
  return http.request<void>("delete", "/api/v1/login-logs");
};

/** 获取角色管理-权限-菜单选项 */
export const getRoleMenu = () => {
  return http.request<Result<RoleMenuItem[]>>("get", "/api/v1/menus/options");
};

export type * from "./schema";
