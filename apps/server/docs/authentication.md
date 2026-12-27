### 身份认证与会话

业务接口采用 **Better Auth Session Token（Bearer）+ Redis 在线凭据双校验** 机制，刷新令牌由后端 `HttpOnly + SameSite=Strict` Cookie 托管（同时兼容非浏览器客户端在请求体显式传入 `refreshToken`）。

##### 认证方式与请求头

| 载体 | 名称 | 必填 | 说明 |
| --- | --- | --- | --- |
| 请求头 | `Authorization` | 受保护接口必填 | 格式为 `Bearer <accessToken>`，由登录或续期接口签发 |
| Cookie | `pureadmin_refresh_token` | 浏览器自动携带 | 后端签发的 `HttpOnly; SameSite=Strict` 刷新令牌，作用域 `/api/v1/auth` |
| 请求头 | `Content-Type` | 含请求体接口必填 | 必须为 `application/json`（登录与 Cookie 续期接口强校验 JSON 类型及来源以防 CSRF） |
| 请求头 | `X-Request-Id` | 否 | 可选调用方链路标识（仅允许 `A-Za-z0-9._-`，最长 64 字符） |

##### 登录与令牌续期流程

1. **创建会话（支持 TOTP 2FA 两步登录与首次强制绑定）**：调用 `POST /api/v1/auth/sessions` 提交用户名与密码。未启用 2FA 的账号直接返回 HTTP `201` 与 `accessToken`、`refreshToken`、`expires` 并写入 `pureadmin_refresh_token` Cookie；已启用且已绑定 2FA 的账号返回 HTTP `200`（`setupRequired: false`、`challengeToken` 有效期 `300` 秒）；管理员强制开启但尚未首次绑定验证器的账号返回 HTTP `200`（`setupRequired: true`、附 `secret`/`otpauthUrl`，`challengeToken` 有效期 `600` 秒）。随后调用 `POST /api/v1/auth/sessions/two-factor` 提交 `challengeToken` 和 6 位动态验证码（已绑定账号亦支持恢复码）完成登录；首次强制绑定成功时将额外一次性返回 8 组 `backupCodes`。
2. **携带访问令牌**：调用任意受保护接口时，在请求头传入 `Authorization: Bearer <accessToken>`。访问令牌默认有效期 `24` 小时，刷新令牌默认有效期 `7` 天。
3. **无感续期**：访问令牌到期后，调用 `POST /api/v1/auth/tokens` 轮换新的访问令牌与刷新令牌；浏览器场景由 HttpOnly Cookie 自动携带，脚本场景可在 JSON 请求体传入 `refreshToken`。
4. **会话治理与安全吊销**：
   - 同一浏览器重新登录会自动回收该浏览器上一次遗留的旧会话，避免产生重复僵尸在线记录；
   - 若用户开启「单点登录」（`singleSession = 1`），新设备登录将立即驱逐其他设备的旧会话；
   - 修改密码、停用/删除用户、变更用户角色或回收角色权限时，服务端将同步吊销全部关联会话（含休眠可续期会话）。
5. **主动登出**：调用 `DELETE /api/v1/auth/sessions/current` 立即销毁当前会话与 Redis 在线凭据并清理刷新 Cookie。

##### curl 调用示例

```bash
# 1. 登录并获取访问令牌（若账号启用 2FA 则返回 challengeToken）
curl -X POST "http://localhost:8080/api/v1/auth/sessions" \
  -H "Content-Type: application/json" \
  -c cookies.txt \
  -d '{"username":"<your-username>","password":"<your-password>"}'

# 1b. 若启用了 2FA，提交挑战令牌与 6 位动态码或恢复码完成登录
curl -X POST "http://localhost:8080/api/v1/auth/sessions/two-factor" \
  -H "Content-Type: application/json" \
  -c cookies.txt \
  -d '{"challengeToken":"<challengeToken>","twoFactorCode":"482913"}'

# 2. 携带 Bearer Token 查询用户列表
curl -X GET "http://localhost:8080/api/v1/users?page=1&limit=20" \
  -H "Authorization: Bearer <accessToken>"

# 3. 使用刷新令牌续期（浏览器场景自动携带 Cookie）
curl -X POST "http://localhost:8080/api/v1/auth/tokens" \
  -H "Content-Type: application/json" \
  -b cookies.txt \
  -c cookies.txt \
  -d '{"refreshToken":"<refreshToken>"}'

# 4. 退出当前会话
curl -X DELETE "http://localhost:8080/api/v1/auth/sessions/current" \
  -H "Authorization: Bearer <accessToken>"
```

##### 在线测试说明

1. 点击右侧「身份验证」面板，在 `BearerAuth` 中粘贴登录接口返回的 `accessToken`；开发与测试环境默认在当前浏览器本地保留调试令牌（生产环境自动关闭持久化以降低令牌残留风险）。
2. `POST /api/v1/auth/sessions`、`POST /api/v1/auth/sessions/two-factor`、`POST /api/v1/auth/registrations` 与 `POST /api/v1/auth/tokens` 属于公开认证入口，无需提前填写 `BearerAuth` 即可直接调试。
3. 如需下载原始 OpenAPI 3.1 JSON 规范文件，在完成文档密码登录后访问 [`/api/v1/docs/openapi.json?download=1`](/api/v1/docs/openapi.json?download=1) 即可直接保存。
