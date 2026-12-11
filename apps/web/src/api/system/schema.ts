import type { ApiResult, PaginationResult } from "@hono-elplus-admin/shared/api";
import type { ApiBody, ApiResponse } from "../contract";

export type Result<T = Record<string, unknown>> = ApiResult<T>;
export type ResultTable<T> = Result<PaginationResult<T>>;
export type SortOrder = "asc" | "desc";
export type IdResult = ApiResponse<"/api/user/create">;
export type OperationResult = ApiResponse<"/api/user/update">;
export type UserListQuery = ApiBody<"/api/user">;
export type UserListItem = ApiResponse<"/api/user">["data"]["list"][number];
export type CreateUserRequest = ApiBody<"/api/user/create">;
export type UpdateUserRequest = ApiBody<"/api/user/update">;
export type UserIdRequest = ApiBody<"/api/user/delete">;
export type BatchUserRequest = ApiBody<"/api/user/batch-delete">;
export type ResetUserPasswordRequest = ApiBody<"/api/user/reset-password">;
export type RoleOption = ApiResponse<"/api/list-all-role", "get">["data"][number];
export type UserRoleIdsRequest = ApiBody<"/api/list-role-ids">;
export type RoleListQuery = ApiBody<"/api/role">;
export type RoleListItem = ApiResponse<"/api/role">["data"]["list"][number];
export type CreateRoleRequest = ApiBody<"/api/role/create">;
export type UpdateRoleRequest = ApiBody<"/api/role/update">;
export type RoleMenuRequest = ApiBody<"/api/role/save-menu">;
export type RolePermissionRequest = ApiBody<"/api/role-menu-ids">;
export type RoleMenuPermissionResult = ApiResponse<"/api/role-menu-ids">;
export type RoleMenuPermissionData = RoleMenuPermissionResult["data"];
export type ApiPermissionRolesResult = ApiResponse<"/api/role-api-permissions/roles", "get">;
export type ApiPermissionRole = ApiPermissionRolesResult["data"][number];
export type ApiPermission = ApiResponse<"/api/role-api-permissions", "get">["data"][number];
export type ApiPermissionDefinition = ApiBody<"/api/role-api-permissions/create">;
export type RoleApiPermissionResult = ApiResponse<"/api/role-api-permission-ids">;
export type RoleApiPermissionData = RoleApiPermissionResult["data"];
export type MenuFlag = boolean | number;
export type MenuItem = ApiResponse<"/api/menu">["data"][number] & { children?: MenuItem[] };
export type RoleMenuItem = ApiResponse<"/api/role-menu">["data"][number] & {
  children?: RoleMenuItem[];
};
export type CreateMenuRequest = ApiBody<"/api/menu/create">;
export type UpdateMenuRequest = ApiBody<"/api/menu/update">;
/** Shared filter UI covers three endpoints; each request retains its own generated contract. */
export type MonitorListQuery =
  | ApiBody<"/api/online-logs">
  | ApiBody<"/api/login-logs">
  | ApiBody<"/api/system-logs">;
export type OnlineUser = ApiResponse<"/api/online-logs">["data"]["list"][number];
export type LoginLog = ApiResponse<"/api/login-logs">["data"]["list"][number];
export type SystemLog = ApiResponse<"/api/system-logs">["data"]["list"][number];
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
export type SystemLogDetailResult = ApiResponse<"/api/system-logs-detail">;
export type SystemLogDetail = SystemLogDetailResult["data"];
