import { BIZ_CODE, type BizCode } from "./types.ts";

/** Public error text is a stable catalog indexed by numeric business code, never a driver exception message. */
export const API_MESSAGES: Record<BizCode, readonly [string, string]> = {
  [BIZ_CODE.OK]: ["操作成功", "Success"],
  [BIZ_CODE.BAD_REQUEST]: ["请求参数缺失或格式不正确", "Missing or invalid request parameters"],
  [BIZ_CODE.INVALID_PARAMS]: ["请求参数缺失或格式不正确", "Missing or invalid request parameters"],
  [BIZ_CODE.SESSION_EXPIRED]: [
    "未登录或登录状态已过期",
    "Authentication required or session expired"
  ],
  [BIZ_CODE.UNAUTHORIZED]: [
    "认证失败或缺少有效凭证",
    "Authentication failed or valid credentials are missing"
  ],
  [BIZ_CODE.FORBIDDEN]: ["无权执行此操作", "You do not have permission to perform this operation"],
  [BIZ_CODE.PERMISSION_DENIED]: [
    "无权执行此操作",
    "You do not have permission to perform this operation"
  ],
  [BIZ_CODE.NOT_FOUND]: ["请求的资源不存在", "The requested resource does not exist"],
  [BIZ_CODE.RESOURCE_ERROR]: [
    "请求的资源不存在或受保护",
    "The requested resource is missing or protected"
  ],
  [BIZ_CODE.CONFLICT]: ["数据冲突，请刷新后重试", "Data conflict; refresh and try again"],
  [BIZ_CODE.PAYLOAD_TOO_LARGE]: ["请求体过大（上限 2MB）", "Payload too large (max 2MB)"],
  [BIZ_CODE.TOO_MANY_REQUESTS]: ["请求过于频繁，请稍后重试", "Too many requests; try again later"],
  [BIZ_CODE.INTERNAL_ERROR]: ["服务器内部错误", "Internal server error"],
  [BIZ_CODE.SERVICE_UNAVAILABLE]: [
    "服务暂时不可用，请稍后重试",
    "Service temporarily unavailable; try again later"
  ],
  [BIZ_CODE.REQUEST_TIMEOUT]: ["请求超时，请稍后重试", "Request timed out; try again later"],
  [BIZ_CODE.GATEWAY_TIMEOUT]: ["请求超时，请稍后重试", "Request timed out; try again later"],
  [BIZ_CODE.NETWORK_ERROR]: [
    "网络连接失败，请稍后重试",
    "Network connection failed; try again later"
  ],
  [BIZ_CODE.AUTH_INVALID_CREDENTIALS]: ["用户名或密码错误", "Invalid username or password"],
  [BIZ_CODE.AUTH_DISABLED]: ["账号已停用", "This account is disabled"],
  [BIZ_CODE.AUTH_CURRENT_PASSWORD]: ["当前密码不正确", "The current password is incorrect"],
  [BIZ_CODE.AUTH_PASSWORD_MISMATCH]: ["两次输入的密码不一致", "Passwords do not match"],
  [BIZ_CODE.AUTH_PASSWORD_LENGTH]: [
    "密码至少包含 {min} 个字符，且不能超过 {max} 个 UTF-8 字节",
    "Password must contain at least {min} characters and no more than {max} UTF-8 bytes"
  ],
  [BIZ_CODE.USER_EXISTS]: ["用户名已存在", "Username already exists"],
  [BIZ_CODE.USER_NOT_FOUND]: ["用户不存在", "User does not exist"],
  [BIZ_CODE.USER_PROTECTED]: [
    "不能修改系统管理员账号",
    "The system administrator account is protected"
  ],
  [BIZ_CODE.ROLE_NOT_FOUND]: ["角色不存在", "Role does not exist"],
  [BIZ_CODE.ROLE_EXISTS]: ["角色标识已存在", "Role code already exists"],
  [BIZ_CODE.ROLE_RESERVED]: ["角色标识为系统保留值", "This role code is reserved"],
  [BIZ_CODE.ROLE_PROTECTED]: ["系统内置角色不允许修改", "Built-in roles cannot be modified"],
  [BIZ_CODE.ROLE_HOME_GRANT]: [
    "角色首页必须包含在菜单权限中",
    "The role home page must be included in its menu grants"
  ],
  [BIZ_CODE.ROLE_HOME_INVALID]: [
    "角色首页必须是已启用、可见且可访问的页面",
    "The role home page must be enabled, visible and accessible"
  ],
  [BIZ_CODE.ROLE_PAGE_MISSING]: [
    "菜单权限中包含不存在的页面",
    "Menu grants contain a missing page"
  ],
  [BIZ_CODE.ROLE_API_MISSING]: [
    "接口权限中包含不存在的权限",
    "API grants contain a missing permission"
  ],
  [BIZ_CODE.PERMISSION_NOT_FOUND]: ["接口权限不存在", "API permission does not exist"],
  [BIZ_CODE.PERMISSION_ASSIGNED]: [
    "已分配的接口权限不能修改请求方法或路径",
    "The method and path of an assigned permission cannot be changed"
  ],
  [BIZ_CODE.MENU_NOT_FOUND]: ["菜单不存在", "Menu does not exist"],
  [BIZ_CODE.MENU_HOME_IN_USE]: [
    "所选页面已设为角色首页，请先取消首页设置",
    "Selected pages are role home pages; remove those assignments first"
  ],
  [BIZ_CODE.MENU_PARENT_MISSING]: ["上级菜单不存在", "Parent menu does not exist"],
  [BIZ_CODE.MENU_SELF_PARENT]: ["上级菜单不能选择自身", "A menu cannot be its own parent"],
  [BIZ_CODE.MENU_NAME_EXISTS]: ["路由名称已存在", "Route name already exists"],
  [BIZ_CODE.MENU_PATH_EXISTS]: ["路由路径已存在", "Route path already exists"],
  [BIZ_CODE.MENU_SELF_OR_DESCENDANT]: [
    "上级菜单不能选择自身或下级菜单",
    "A parent cannot be the current menu or its descendant"
  ],
  [BIZ_CODE.MENU_BUTTON_CANNOT_PARENT]: [
    "按钮不能作为上级菜单",
    "A button cannot be a parent menu"
  ],
  [BIZ_CODE.PERMISSION_HOME_GRANT]: [
    "只能设置自身已有权限范围内的角色首页",
    "You can only set a home page within your existing grants"
  ],
  [BIZ_CODE.PERMISSION_PAGE_GRANT]: [
    "只能分配自身已有页面权限范围内的角色",
    "You can only assign roles within your page grants"
  ],
  [BIZ_CODE.PERMISSION_API_GRANT]: [
    "只能分配自身已有接口权限范围内的角色",
    "You can only assign roles within your API grants"
  ],
  [BIZ_CODE.PERMISSION_BUILTIN_ROLE]: ["无权分配系统内置角色", "You cannot assign built-in roles"],
  [BIZ_CODE.PERMISSION_ADMIN_ONLY]: [
    "只有管理员可以执行此操作",
    "Only administrators can perform this operation"
  ],
  [BIZ_CODE.PERMISSION_BUTTON_ADMIN_ONLY]: [
    "只有管理员可以创建按钮权限",
    "Only administrators can create button permissions"
  ],
  [BIZ_CODE.PERMISSION_BUTTON_EDIT_ADMIN_ONLY]: [
    "只有管理员可以修改按钮权限",
    "Only administrators can modify button permissions"
  ],
  [BIZ_CODE.PERMISSION_MENU_GRANT]: [
    "只能配置自身已有权限范围内的菜单",
    "You can only configure menus within your existing grants"
  ],
  [BIZ_CODE.PERMISSION_BUTTON_DELETE_ADMIN_ONLY]: [
    "只有管理员可以删除按钮权限",
    "Only administrators can delete button permissions"
  ]
};

/** Only reviewed scalar values may be interpolated into public messages. */
export type MessageParams = Record<string, string | number>;
