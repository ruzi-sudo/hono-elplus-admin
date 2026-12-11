# 开发者文档

本目录承载面向开发者的协作流程、业务契约与运维说明。模板定位与兼容策略见根 [README.md](../README.md)；Git 协作与发布见 [协作手册](project/git-workflow.md)，AI 执行规则、计划、记录与模板见 `.agents/skills/project-conventions/`。已落地的阶段设计与实施计划已清理，当前行为以源码、Schema 和测试为准；本文不代表本轮验收通过。

## 使用与运维

详细功能、工程结构、常用命令、环境配置与初始化安全说明见 [项目使用指南](project-guide.md)。项目流程、协作与版本发布等非业务文档统一放在 `project/`；AI 专属规则、计划与记录仍放项目 Skill。

| 文档                                          | 内容                                                                    |
| --------------------------------------------- | ----------------------------------------------------------------------- |
| 根 [README.md](../README.md)                  | 安装、启动、命令、模板定位与能力边界                                    |
| [运维手册](operations.md)                     | Node 22、容器与阿里云 FC 部署、权限与会话、初始化、代理、备份恢复和日志 |
| [模板安全基线](security-baseline.md)          | 新增功能安全评审、上传/Webhook 红线、全链路控制与模板当前缺口           |
| [Git 协作与发布流程](project/git-workflow.md) | 分支协作、Changesets、版本 PR、Tag、发布恢复与可选云部署边界            |

## 数据校验与契约

测试命令、后台 API / OpenAPI / 登录 E2E 示例与业务扩展步骤见 [测试指南](testing.md)。

- `packages/shared/src/validation/` 是前后端共享字段规则的来源，请求类型从 Schema 派生，服务端补充 OpenAPI 元信息。用户名 2–64 字符；新建和改密至少 6 字符、最多 72 UTF-8 字节，登录与旧密码验证不截断输入。邮箱检查格式，注册确认密码须一致。角色、接口权限、菜单保留各自长度、枚举与条件必填规则。
- Zod 负责结构与静态规则；授权、唯一性与数据库约束仍由服务端负责。不要为已验证的内部数据逐层重复解析，也不能把浏览器缓存当成授权依据。
- 登录/刷新成功响应在持久化前运行时校验；非法响应不写入身份缓存。Cookie、localStorage 恢复校验结构，损坏 JSON 或字段返回无有效身份，不抛未处理解析异常。普通业务错误不清理身份。
- 两个服务入口及 DB 建池边界校验配置；显式非法端口、TTL、布尔值或 URL 拒绝继续，不静默回退。错误只给出安全字段信息，不包含配置原值、密码、token 或原始认证响应。
- API 类型由 Server/OpenAPI 各自源 Schema 生成；`packages/api` 提供消费出口。Web 用户、角色、菜单、监控与个人信息传输类型派生生成契约；认证另有运行时校验和编译断言，动态路由视图模型独立维护。`pnpm api:check` 检测产物漂移，不覆盖文件。

## 国际化与 API 文案

- 页面使用 `vue-i18n`，资源位于 `apps/web/locales/zh-CN.yaml` 与 `en.yaml`。新增应用文案同步两种语言，使用语义化 key 和命名插值，不拼接固定中文语序。
- 页面语言使用 `zh` / `en`，沿用项目命名空间的本地持久化；管理端缺省中文，缺失文案回退英文。组件库、标题及 HTML lang 跟随选择。表头、选项和校验提示需在切换后更新，避免在模块初始化时缓存翻译结果。
- 用户输入、数据库业务内容、技术标识和日志事件不自动翻译。内置菜单可存翻译 key；自定义菜单原文按业务数据保留。
- API 消息唯一来源为 `packages/shared/src/api/messages.ts`；页面不要复制该目录。`code` 表达处理类别，`messageKey` 表达具体错误，`msgParams` 提供安全插值，`msg` 是可直接展示的兜底文案。完整响应和兼容变更见 [运维手册](operations.md#权限会话与故障契约)。
- 语言协商沿用 `Accept-Language`；Server 缺省中文，OpenAPI 缺省英文。管理端收到错误时按当前语言解析共享 key，普通错误由调用方提示，401 身份过期由 HTTP 入口处理。
- `msg` 命名主要用于契约一致性。单次改名只省 4 个原始字节，不能据此宣称显著性能提升；部署压缩阈值和直连服务的压缩行为见 Nginx 与部署配置。

## 工程配置与共享模块

| 类型                 | 归属与扩展方式                                                                                                             |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| 共享 TypeScript 配置 | `packages/typescript-config/`；消费者声明 `@hono-elplus-admin/typescript-config: workspace:*` 开发依赖，通过包名 `extends` |
| 仓库工具             | pnpm、Turbo、oxlint、oxfmt、commitlint 保留根入口；共享配置 JSON 纳入 Turbo 缓存输入                                       |
| 应用构建与 DB 工具   | Vite、PostCSS、Stylelint、Drizzle 等留在所属应用；依赖应用路径、环境或框架的配置不抽共享                                   |
| 运行时契约           | `packages/shared/src/` 按 `api/`、`logging/`、`errors/`、`validation/`、`env/` 分责；不放工程配置包                        |
| API 生成契约         | `packages/api/`；纯类型出口使用 `shared/api`，避免引入日志运行时聚合入口                                                   |

- `base.json` 只放平台无关默认值；`node.json` 用于 Server/OpenAPI/DB，不注入 DOM；`vue.json` 补充 Vue JSX，Vue/跨端 Shared 显式声明所需 Web 标准库。当前沿用 `ESNext` / `bundler`，显式 `.ts` 相对导入由 `rewriteRelativeImportExtensions` 在输出时改写；切换 NodeNext 须核对源码包出口与启动方式。
- 每个 workspace 保留本地 `tsconfig.json` 的 include、输出和类型环境。新增 preset 须有实际消费者；共享配置不包含密钥、环境读取、数据库连接、业务逻辑或应用私有 alias。
- 运行环境与操作系统分别管理。Windows/macOS/Linux 共用配置；跨端代码只使用消费者均支持的标准 API，Node IO 和浏览器 DOM/存储留在应用边界。Shared 的 DOM 类型不授权浏览器专属运行时依赖。
- 工程脚本使用跨平台 TS 与原生路径工具；路径大小写、UTF-8 与行尾遵循仓库约定。单平台通过不等同于所有平台通过。
- 按独立职责与实际消费者拆分，共同变化的短函数可同文件；目录入口组合导出，内部直接依赖具体模块，避免根入口依赖环、空转发层与无消费者配置。
