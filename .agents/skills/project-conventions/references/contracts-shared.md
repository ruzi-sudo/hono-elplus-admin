# API 契约、开放平台与共享工具

## API 归属与信任边界

| 所属 | 职责 | 不应承担 |
| --- | --- | --- |
| `apps/server` | 内部管理 API、Better Auth 会话与 RBAC，端口 8080 | 不把内部用户管理接口作为 API Key 接口直接暴露 |
| `apps/openapi` | 第三方开放接口，`/v1/*`、API Key，端口 8081 | 不默认接受后台会话代替 API Key，不默认拥有 DB/后台 RBAC 依赖 |
| `packages/api` | 两套 OpenAPI 契约与消费类型出口 | 不实现数据库查询、鉴权或请求执行 |
| `packages/shared` | 跨端类型、业务码、纯工具，以及现有显式日志出口 `logEvent` | 不依赖 DB、apps、DOM，不在模块导入时连接依赖或执行业务副作用 |
| `packages/db` | Schema 与连接池唯一出口 | 不给浏览器提供可引用的 DB 运行时 |

- 路由/Schema 定义请求、响应、权限和协议行为，service 承担业务规则；数据库 Schema 不直接作为公开响应，显式筛选敏感字段。
- 创建/更新、单删/批删采用一致授权与目标存在性检查；身份来自鉴权上下文，不相信请求传入的 userId 或管理员标志。
- 错误、语言、requestId、日志、重试与超时细则沿用 `backend.md`，不要为开放平台再建立另一套不一致契约。

## 契约生成与类型消费

| 目标 | 在线文档默认地址 | 生成文件 | 命令 |
| --- | --- | --- | --- |
| Server | `http://127.0.0.1:8080/api/docs/openapi.json` | `packages/api/server.openapi.json`、`src/server.d.ts` | `pnpm api:gen server [--offline]` |
| OpenAPI | `http://127.0.0.1:8081/docs/openapi.json` | `packages/api/openapi.json`、`src/openapi.d.ts` | `pnpm api:gen openapi [--offline]` |

- Schema / 路由为生成来源；不直接手改生成 JSON / d.ts。修复契约时更新源定义，再重新生成并检查产物差异。
- `--offline` 是进程内导出 app 契约，不启动监听；生成工具使用根级固定依赖 `openapi-typescript@7.13.0`，不通过 dlx 临时获取版本。依赖安装仍可能联网，offline 不承诺整个安装过程完全断网。
- TypeScript 7 不提供工具所需的 JS Compiler API，因此 `pnpm-workspace.yaml` 将 `openapi-typescript>typescript` override 固定为 `6.0.3`；边界脚本使用 `typescript-parser` npm alias 指向 `typescript@6.0.3`。这些工具依赖与业务编译器分开，业务编译保持 TypeScript 7。
- 在线来源可由 `SERVER_OPENAPI_URL` / `OPENAPI_SPEC_URL` 指定；不在 URL 中放凭证，不从不可信远端导入契约作为项目事实。
- 类型通过包声明的出口消费，如 `import type { paths } from "@hono-elplus-admin/api/server"`；避免跨包引用私有源文件。Browser 只导入类型，不带入服务端运行时。
- Web 用户、角色、菜单及监控传输类型通过 `src/api/contract.ts` 派生 Server OpenAPI；认证运行时校验仍复用 Shared Schema。动态路由视图模型独立维护，不宣称所有接口已全面由 OpenAPI 驱动。
- Schema 覆盖主要成功/错误状态、nullable/optional、分页与时间格式；生成成功不证明服务端实际行为吻合，需 app.request 或集成边界验证。
- 两套 API 改动分别生成对应目标；涉及共享响应契约时核对两个目标。被忽略产物按仓库策略处理，不强制提交或规避 `.gitignore`。
- `pnpm api:check` 在临时目录离线生成两套契约，对比工作区已保存产物并检查消费者类型，不自动覆盖过期文件；更新使用 `pnpm api:gen`。`pnpm boundaries:check` 检查跨包依赖边界。检查通过不替代实际授权和协议行为测试。
- `packages/api/src/contract-check.ts` 检查生成的登录请求与 Web 同用 shared Schema 的 `Required<_output>` 兼容，登录/刷新响应作双向兼容断言；`auth.routes` 复用已有成功响应 Schema。该证明覆盖这些认证契约及关键路径存在性，不代表所有接口消费者已覆盖。
- 边界检查覆盖 apps/packages 中维护的 TS/JS/Vue 导入及 Web/shared 的 dependencies、devDependencies、peerDependencies；不扫描 tests 和生成 d.ts，不将静态导入检查表述为运行时行为证明。
- 检查解析 `@/`、`@build/` 别名，以及 import type expression、import equals require；不能借别名或类型导入绕过包边界。

## 开放平台注意点

- API Key 从环境配置加载，空配置拒绝全部鉴权；支持的请求头以鉴权中间件为准，密钥不进入响应、日志、文档示例或前端构建。
- 公共健康检查与受保护业务路由分清；新增路由核对鉴权挂载次序，不因前缀变化漏掉鉴权。
- `/v1/*` 是当前公开命名空间；破坏性调整评估外部消费者与版本策略，在功能设计中明确，不套用内部前后端同步发版假设。
- 默认英文错误和有效 Accept-Language 协商均需回归；404、正文过大、超时、鉴权失败与未知异常沿用统一安全响应。
- 当前开放平台无 DB 就绪探测；只有实际引入 DB/Redis 等依赖时才增加对应就绪与关闭逻辑，不提前复制 Server 全套依赖。
- API Key 不是后台角色身份；若需要租户、接口范围、配额或轮换能力，单独确认设计，不能宣称现有静态 key allowlist 已具备。
- 新增上传、入站/出站 Webhook 或第三方 URL 消费时，按 [模板安全基线](../../../../docs/security-baseline.md) 契约其输入大小/类型、验签/防重放/幂等、SSRF、限流、超时、响应预算和错误行为。

## 工具函数与共享类型

| 工具特性 | 放置位置 | 示例 / 注意 |
| --- | --- | --- |
| 跨端纯计算、无环境依赖 | `packages/shared/src/` | 错误码、语言协商、格式无关的数据变换 |
| 浏览器/DOM/页面行为 | `apps/web/src/utils/` 或业务域 | focus、下载、主题、页面状态；不得反向污染 shared |
| 服务端依赖与业务行为 | Server/OpenAPI 的 service 或负责模块 | DB、Redis、鉴权、外部请求；不能伪装成纯共享 helper |
| 工程操作 | 根 `scripts/` | 初始化、生成、清理；输入、退出码和副作用需明确 |

- 先查已有负责层与原生能力，不为了通用化创建只用一次的工具库；确有独立职责的函数可保留在同一模块，不按行数拆文件。
- 导出类型与函数带 TSDoc，说明边界、空值、单位、时区及失败行为；不静默改变输入数组/对象，不隐藏进程环境读取或网络副作用。
- 信任边界做运行时校验，TS 类型不能验证外部 JSON；不要用 `as` 掩盖未验证数据。纯计算与 IO 分清，方便验证且避免引入依赖环。
- 可跨端复用的字段与认证契约归入 `packages/shared/src/validation/`，按业务域组织，由 Zod 派生类型；配置 Schema 归入 `src/env/`，按基础、数据库及服务拆分，通过 `shared/env/<consumer>` 消费。OpenAPI 元信息留在服务端，Element Plus 错误展示留在前端；已验证内部参数不逐层重复解析。
- API 消息、响应、业务码与分页类型归入 `src/api/`；日志脱敏、输出、请求体读取归入 `src/logging/`；依赖故障分类归入 `src/errors/`。根出口只组合导出，新代码优先使用职责子路径；不要重新建立混合协议与日志的 `api-contract.ts`。
- 测试覆盖实际规则、非法输入与边界；共享工具改变后核对两个服务和前端消费者，不只验证单个 helper。
- 当前 Web 依赖含 `dayjs`，尚未安装 `date-fns`。已有用法不为统一库而迁移；新逻辑先判断原生日期能力是否足够，需要日期库时遵循主 Skill 的 date-fns 选择并明确依赖变更，不虚构已安装能力。新增依赖确认平台与浏览器兼容、包大小及运行/开发分类，不擅自升级主版本。

## 已核对的实现入口

| 关注点 | 当前证据 | 使用边界 |
| --- | --- | --- |
| DB 出口 | `packages/db/src/index.ts`、`schema/index.ts` | 当前包直接导出 TS，无独立 build 脚本；环境加载须发生在读取 DB 配置之前 |
| 共享工具 | `packages/shared/src/api/`、`logging/`、`errors/` | 翻译、响应、脱敏等纯计算与 `logEvent` 的显式输出分清；不是所有导出都无副作用 |
| 契约生成 | `scripts/gen-api.ts`、`packages/api/package.json`、根 `api:check`、`.github/workflows/quality.yml` | 两个目标与包出口已配置；固定工具生成两套契约并编译消费者证明，CI/Release 复用同一质量 workflow；运行结果见对应实施记录 |
| 内部鉴权挂载 | `apps/server/src/routes/app.route.ts` 及访问策略实现 | 模板加固改为显式访问策略；核对 method/path、公共 allowlist 与匿名拒绝测试，不凭目录推断受保护 |

表中是实现事实与检查入口，不是新增架构要求；调整这些实现前仍需根据具体需求判断。
