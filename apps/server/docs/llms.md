[LLM 接口文档（/api/v1/docs/llms.txt）](/api/v1/docs/llms.txt)

将 `llms.txt` 链接提供给任意 AI 编程工具或 Agent（如 Cursor、Claude、Antigravity、ChatGPT），即可**免密码**直接读取完整的 RESTful 接口路径、认证流程、参数约束、字段枚举与错误规范。

访问入口清单：

- [`/api/v1/docs/llms.txt`](/api/v1/docs/llms.txt)（标准入口，公开免密码，支持跨域读取）
- [`/api/v1/llms.txt`](/api/v1/llms.txt)（简短别名，公开免密码）
- [`/api/v1/docs/llm.txt`](/api/v1/docs/llm.txt)（兼容别名，公开免密码）
- [`/api/v1/docs/openapi.json`](/api/v1/docs/openapi.json)（OpenAPI 3.1 机器可读 JSON，需文档密码登录或 Basic Auth）
- [`/api/v1/docs/openapi.json?download=1`](/api/v1/docs/openapi.json?download=1)（下载 `openapi.json` 附件，需文档密码登录或 Basic Auth）
