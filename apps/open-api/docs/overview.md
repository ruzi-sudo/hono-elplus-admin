### 接入说明

本文档提供 **PureAdmin Open API**（基于 Hono + Bun + OpenAPI 3.1）的对外公共服务接口规范，独立部署并与后台管理接口完全隔离，分为**公开匿名查询服务**与**受 HMAC-SHA256 签名保护的开放接入服务**两类。

##### 开始之前需要完成的工作

- 确认目标环境的开放服务基础地址（本地默认 `http://127.0.0.1:8081`）与网络出口策略。
- 调用受保护开放接口前，需向平台管理员申请分配独立的 `X-App-Key` 与至少 32 位随机 `Secret Key`，并确认已开通目标接口所需 `scope` 权限及可选来源 IP 白名单。
- 如客户端服务器存在时钟偏移，建议先调用 `GET /open/v1/meta` 对齐服务端标准时间戳。

##### 接入流程

- **统一路径前缀**：全部对外开放接口挂载在 `/open/v1` 下，仅开放标准 `GET` / `POST` 方法，无需后台管理登录态或 Cookie。
- **分级访问策略**：`GET /open/v1/health`、`GET /open/v1/meta`、`GET /open/v1/announcements` 支持匿名只读访问（受严格 IP 限流保护）；`POST /open/v1/echo` 等受保护端点强制校验 `X-App-Key`、`X-App-Timestamp`、`X-App-Nonce`、`X-App-Signature` 四组签名请求头及接口 `scope`。
- **数据格式与时间**：请求与响应均采用 `application/json; charset=utf-8`，写接口严格要求 `Content-Type: application/json` 且拒绝未声明字段；所有时间字段均为 ISO 8601 UTC 字符串。
- **在线调试安全**：右侧「身份验证」面板填写的 `X-App-Secret` 仅在浏览器本地参与签名计算，发送请求前会被自动删除，不会随 HTTP 报文发出。

##### 业务流程

- **健康探活与时钟校准**：调用 `GET /open/v1/health` 检查服务可用性；调用 `GET /open/v1/meta` 获取服务端时间戳及签名窗口。
- **公开信息查询**：调用 `GET /open/v1/announcements` 分页拉取平台公开公告与维护通告。
- **签名联调验证**：按下方「请求签名」规则签名后调用 `POST /open/v1/echo`，核对服务端返回的 `bodySha256`、`requestId` 与防重放行为。
