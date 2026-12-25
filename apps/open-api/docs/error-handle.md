#### HTTP 状态码

| 状态码 | 含义                   | 说明                                                                             |
| ------ | ---------------------- | -------------------------------------------------------------------------------- |
| `200`  | OK                     | 请求处理成功，返回标准 `{ data }` 或 `{ data, pagination }`                      |
| `401`  | Unauthorized           | 缺少签名头、签名头格式错误、时间戳超出偏移窗、Nonce 重放、应用无效或签名校验失败 |
| `403`  | Forbidden              | 客户端来源 IP 不在应用白名单内，或应用缺少目标接口所需 `scope` 权限              |
| `404`  | Not Found              | 请求的资源路径不存在，或开放文档开关 `OPEN_API_ENABLE_DOCS` 已关闭               |
| `413`  | Payload Too Large      | 请求体超过服务硬上限（默认 `1 MiB`）                                             |
| `415`  | Unsupported Media Type | 写接口请求头 `Content-Type` 不是 `application/json`                              |
| `422`  | Unprocessable Entity   | 查询参数或 JSON 请求体未通过 Zod 严格 Schema 校验（含未知额外字段）              |
| `429`  | Too Many Requests      | 触发全局 IP、公开接口 IP、单 AppKey 配额或失败验签惩罚限流                       |
| `500`  | Internal Server Error  | 服务端内部异常（已脱敏，不返回内部堆栈信息）                                     |
| `504`  | Gateway Timeout        | 单次请求处理超过服务端超时上限（默认 `15` 秒）                                   |

#### 响应格式

成功响应（HTTP `200`）统一使用 `{ data }`（分页列表为 `{ data, pagination }`），错误响应（HTTP `4xx` / `5xx`）统一为扁平英文 `{ code, message }`（不含 `data` 或外层 `error` 包装，`code` 与 HTTP 状态码保持一致）：

```json
{
  "code": 401,
  "message": "Invalid request signature"
}
```

#### 常见错误示例

- **签名或凭证校验失败（`401`）**：`{"code":401,"message":"Invalid request signature"}`
- **时间戳超出允许偏移窗（`401`）**：`{"code":401,"message":"Request timestamp expired"}`
- **Nonce 重放拦截（`401`）**：`{"code":401,"message":"Request nonce has already been used"}`
- **缺少接口权限或 IP 未授权（`403`）**：`{"code":403,"message":"Insufficient scope for this endpoint"}`
- **请求体非 JSON（`415`）**：`{"code":415,"message":"Content-Type must be application/json"}`
- **参数字段校验失败（`422`）**：`{"code":422,"message":"Invalid input: the field limit (Number must be less than or equal to 50)"}`
- **触发限流或失败惩罚封禁（`429`）**：`{"code":429,"message":"Too many requests, please try again later"}`

#### 参数与安全限制

- **请求体上限**：单次 HTTP 请求体最大 `1 MiB`，空闲连接超时 `15` 秒，单请求处理超时 `15` 秒。
- **限流与响应头**：全站单 IP 默认 `120 次/分钟`，公开端点单 IP 默认 `60 次/分钟`，受保护端点默认单 AppKey `300 次/分钟`（可按应用单独配置，上限 `10000`），连续验签失败达 `20 次/5 分钟` 触发来源 IP 惩罚限流；响应头附带 `X-RateLimit-Limit`、`X-RateLimit-Remaining`、`X-RateLimit-Reset` 与 `X-Request-Id`。
- **接口参数边界**：`GET /open/v1/announcements` 的 `page` 范围 `1-1000`、`limit` 范围 `1-50`；`POST /open/v1/echo` 的 `message` 长度 `1-500` 且禁止控制字符，`metadata` 最多 `10` 项、键名匹配 `^[a-zA-Z0-9._-]{1,64}$` 且拒绝原型污染键，单字符串值上限 `128` 字符。
