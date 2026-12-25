[LLM 接口文档（/open/v1/docs/llms.txt）](/open/v1/docs/llms.txt)

将 `llms.txt` 链接提供给任意 AI 编程工具或 Agent，即可快速读取完整的对外公共接口定义、HMAC-SHA256 签名规则、防重放规范与错误码契约。

同时兼容以下机器可读访问入口（均受环境变量 `OPEN_API_ENABLE_DOCS` 开关控制）：

- [`/open/v1/docs/llms.txt`](/open/v1/docs/llms.txt)（标准入口）
- [`/open/v1/llms.txt`](/open/v1/llms.txt)（简短别名）
- [`/open/v1/docs/llm.txt`](/open/v1/docs/llm.txt)（兼容别名）
- [`/open/v1/docs/openapi.json`](/open/v1/docs/openapi.json)（OpenAPI 3.1 机器可读规范）
