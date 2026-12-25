### 请求签名

受保护的开放接口仅限合作方**服务端**调用，严禁将 `Secret Key` 硬编码在前端代码、移动端安装包或公开代码仓库中。每个请求必须使用独立随机 `X-App-Nonce` 与实时时间戳以防御重放攻击。

##### 签名请求头

| 请求头            | 必填 | 说明                                                                 |
| ----------------- | ---- | -------------------------------------------------------------------- |
| `X-App-Key`       | 是   | 平台分配的应用标识（8-64 位字母、数字、`_`、`-`）                    |
| `X-App-Timestamp` | 是   | 当前 Unix 秒级时间戳（允许与服务端偏移默认 `±300` 秒）               |
| `X-App-Nonce`     | 是   | 单次请求唯一随机串（16-64 位 `[A-Za-z0-9_-]`，时间窗内不可重复使用） |
| `X-App-Signature` | 是   | 64 位小写十六进制 `HMAC-SHA256` 签名                                 |

##### 签名原文拼接规则

```text
canonicalString = `${timestamp}\n${nonce}\n${METHOD}\n${pathname}\n${canonicalQuery}\n${sha256Hex(rawBody)}`
X-App-Signature = hex(HMAC-SHA256(secretKey, canonicalString))
```

- `timestamp`：与 `X-App-Timestamp` 一致的 Unix 秒级整数字符串。
- `nonce`：与 `X-App-Nonce` 一致的单次随机串（建议 16 字节随机数的 32 位十六进制表示）。
- `METHOD`：大写 HTTP 方法名（如 `GET`、`POST`）。
- `pathname`：含前缀 `/open/v1` 的纯路径（如 `/open/v1/echo`），**不包含** `?` 及查询参数。
- `canonicalQuery`：将查询参数按 `key` 字典序（同 `key` 按 `value` 字典序）排序后以 `encodeURIComponent(k)=encodeURIComponent(v)` 用 `&` 拼接；无查询参数时为空字符串 `""`。
- `sha256Hex(rawBody)`：原始请求体 UTF-8 字节的 64 位小写 SHA-256 摘要；`GET`、`HEAD` 或空请求体固定为空串摘要 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`。

##### Node.js / Bun 签名与 curl 调用示例

```js
import { createHash, createHmac, randomBytes } from "node:crypto";

const appKey = "demo_partner_app";
const secretKey = process.env.OPEN_API_DEMO_SECRET;
const method = "POST";
const pathname = "/open/v1/echo";
const body = JSON.stringify({
  message: "Hello Open API",
  metadata: { env: "staging", retries: 0 },
});

const timestamp = Math.floor(Date.now() / 1000).toString();
const nonce = randomBytes(16).toString("hex");
const bodySha256 = createHash("sha256").update(body, "utf8").digest("hex");
const canonicalString = [
  timestamp,
  nonce,
  method,
  pathname,
  "",
  bodySha256,
].join("\n");
const signature = createHmac("sha256", secretKey)
  .update(canonicalString, "utf8")
  .digest("hex");

console.log({ timestamp, nonce, signature });
```

```bash
curl -sS -X POST "http://127.0.0.1:8081/open/v1/echo" \
  -H "Content-Type: application/json" \
  -H "X-App-Key: demo_partner_app" \
  -H "X-App-Timestamp: 1798165800" \
  -H "X-App-Nonce: 8f14e45fceea167a5a36dedd4bea2543" \
  -H "X-App-Signature: <64位小写HMAC-SHA256签名>" \
  -d '{"message":"Hello Open API","metadata":{"env":"staging","retries":0}}'
```

##### 在线测试说明

1. 公开接口（`/health`、`/meta`、`/announcements`）可直接点击测试，无需填写应用凭证。
2. 调试受保护接口（如 `POST /open/v1/echo`）前，请先在页面「身份验证」面板填写有效的 `X-App-Key` 与 `X-App-Secret`（非生产环境默认保存在本地浏览器中，生产环境不持久化）。
3. `X-App-Timestamp` 留空或保持 `<timestamp>` 时自动使用当前 Unix 秒；`X-App-Nonce` 留空或保持 `<nonce>` 时每次自动生成 32 位随机串；也可手动填入固定值以验证过期或重放拦截。
4. 点击发送时，浏览器本地钩子会自动计算 `X-App-Signature` 并在发出网络请求前移除 `X-App-Secret`；未填写有效凭证或仍为占位符时将被本地阻断。
