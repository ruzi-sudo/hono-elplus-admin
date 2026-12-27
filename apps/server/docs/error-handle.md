全部 `/api/v1` 业务接口统一采用标准 HTTP 状态码与固定 JSON 响应契约；除 `204 No Content` 外均返回 UTF-8 JSON，且全部错误消息 `message` 统一使用清晰的英文说明，便于前端与集成方按状态码和字段路径定位问题。

#### HTTP 状态码

| 状态码 | 含义 | 触发场景说明 |
| --- | --- | --- |
| `200` | OK | 查询、更新或令牌刷新成功 |
| `201` | Created | 新建资源或创建登录会话成功（附 `Location` 响应头） |
| `204` | No Content | 删除、退出登录、保存授权、调整排序或修改密码成功（无响应体） |
| `400` | Bad Request | JSON 语法损坏、业务规则冲突（如密码复杂度不符、旧密码错误、尝试重排按钮菜单或跨父级菜单） |
| `401` | Unauthorized | 未提供令牌、账号密码错误、会话已过期、被管理员强退或被单点登录挤下线 |
| `403` | Forbidden | 账号停用、缺少接口权限或按钮权限、尝试越权操作内置/上级/平级角色或用户、Cookie CSRF 校验拦截、公开注册已关闭 |
| `404` | Not Found | 目标用户、角色、菜单、接口权限、在线会话或系统日志不存在 |
| `409` | Conflict | 唯一性冲突（用户名/角色编码/路由名/路径/接口编码重复）、菜单被角色设为默认首页无法停用删除，或同级菜单并发变更需刷新重试 |
| `422` | Unprocessable Entity | 请求路径、查询参数或请求体未通过 Zod Schema 字段校验 |
| `429` | Too Many Requests | 触发登录、注册、续期、个人改密或文档访问限流（响应头返回 `X-RateLimit-Limit` / `X-RateLimit-Remaining` / `X-RateLimit-Reset`） |
| `500` | Internal Server Error | 服务端未预期异常 |
| `503` | Service Unavailable | Redis 会话存储暂不可用或文档访问密码未配置 |

#### 响应格式

单对象 / 列表成功响应（HTTP `200` / `201`）：

```json
{
  "data": {
    "id": 12
  }
}
```

分页集合成功响应（HTTP `200`）：

```json
{
  "data": [
    {
      "id": 1,
      "username": "admin"
    }
  ],
  "pagination": {
    "page": 1,
    "limit": 20,
    "total": 1,
    "totalPages": 1,
    "hasNext": false,
    "hasPrev": false
  }
}
```

无内容成功响应（HTTP `204`）：响应体为空。

错误响应（HTTP `4xx` / `5xx`，**不包含 `data` 字段**，`code` 与 HTTP 状态码保持一致）：

```json
{
  "code": 422,
  "message": "Invalid input: the field username (String must contain at least 2 character(s))"
}
```

#### 常见错误示例

JSON 请求体格式错误（HTTP `400`）：

```json
{
  "code": 400,
  "message": "Malformed JSON in request body"
}
```

未登录或会话失效（HTTP `401`）：

```json
{
  "code": 401,
  "message": "Authentication required"
}
```

缺少服务端接口或按钮授权（HTTP `403`）：

```json
{
  "code": 403,
  "message": "Missing API permission: DELETE /users/:id"
}
```

业务唯一性或并发冲突（HTTP `409`）：

```json
{
  "code": 409,
  "message": "Menu list changed, please refresh and try again"
}
```

字段级参数校验失败（HTTP `422`）：

```json
{
  "code": 422,
  "message": "Invalid input: the field email (Invalid email)"
}
```

触发频率限制（HTTP `429`）：

```json
{
  "code": 429,
  "message": "Too many sign-in attempts, please try again later"
}
```

#### 接口业务参数限制

- **强口令规则**：新建用户、自助注册、重置密码与个人改密的新密码长度须为 `8–128` 字符，禁止空白/控制字符，且至少包含小写字母、大写字母、数字、符号中的 `2` 类。
- **分页查询上限**：所有分页列表接口（`GET /api/v1/users`、`GET /api/v1/roles`、`GET /api/v1/online-users`、`GET /api/v1/login-logs`、`GET /api/v1/system-logs`）默认 `page=1`、`limit=20`，单页最大 `limit=100`。
- **批量删除上限**：批量删除用户、登录日志与系统操作日志单次最多提交 `100` 个正整数 ID（空数组为安全无操作）。
- **菜单同级排序上限与隔离**：`PUT /api/v1/menus/order` 仅允许超级管理员且具备 `system-menu:edit` 调用；`orderedIds` 须为 `1–500` 个唯一正整数且完整覆盖同一 `parentId` 下的全部 `menuType=0` 菜单，禁止包含按钮类型或跨父级混排。
- **角色与权限越权限制**：每名用户仅关联单一角色（`roleId`）；内置角色 `admin` / `common` 受保护，禁止删除或改动核心编码；非管理员仅可查看和管理权限严格低于自身的角色及对应用户，且已分配给角色的接口权限禁止修改 HTTP 方法与路径。
- **2FA 双因素认证约束**：TOTP 密钥采用 AES-256-GCM 静态加密存储、恢复码采用加盐 SHA-256 哈希一次性核销；个人待确认绑定密钥与登录首次强制绑定挑战在 Redis 保留 `10` 分钟，常规两步登录 `challengeToken` 保留 `5` 分钟，6 位动态码支持 `±30` 秒时钟容错并做单次防重放；管理员可在用户管理中一键开启/停用目标用户 2FA（未绑定验证器时下次登录强制扫码绑定，切换其他用户 2FA 状态将同步吊销其在线会话），开启/关闭个人已绑定 2FA 及重置恢复码均需验证当前密码。
- **频率限制**：登录、2FA 二次校验与配置、注册、令牌刷新、个人改密及文档认证接口均已启用按 IP 与账号/令牌维度的服务端限流保护；触发后返回 HTTP `429`，具体配额、剩余次数与重置时间请以响应头 `X-RateLimit-Limit`、`X-RateLimit-Remaining`、`X-RateLimit-Reset` 为准。
