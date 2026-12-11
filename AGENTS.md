# AGENTS.md

`hono-elplus-admin` 全栈 Monorepo 模板的 AI 协作入口。只保留导航、常用命令和硬边界；详细规则按任务读取，不全量加载 Skill 或历史文档。

## 1. 常用命令

| 场景                               | 命令                                                                               |
| :--------------------------------- | :--------------------------------------------------------------------------------- |
| 初始化 / 体检 / 重置本地 `.local/` | `pnpm dev:setup` / `pnpm dev:setup doctor` / `pnpm dev:setup reset`                |
| 启动本地 MySQL + Redis             | `pnpm docker up`（`down` / `restart` / `logs` / `status`）                         |
| 数据库迁移与管理员 Seed            | `pnpm db init`（仅空库） / `pnpm db generate` / `pnpm db migrate` / `pnpm db seed` |
| 同步 OpenAPI 契约类型              | `pnpm api:gen [server\|openapi] [--offline]`                                       |
| 全量静态检查 / 测试 / 构建         | `pnpm check` / `pnpm test` / `pnpm build`                                          |

## 2. 目录边界

| 目录              | 包名                           | 职责                                                    |
| :---------------- | :----------------------------- | :------------------------------------------------------ |
| `apps/web`        | `@hono-elplus-admin/admin-web` | Vue 3 + Element Plus + Pure Admin 管理端                |
| `apps/server`     | `@hono-elplus-admin/server`    | 内部管理后台 API（8080，Better Auth + RBAC）            |
| `apps/openapi`    | `@hono-elplus-admin/openapi`   | 第三方开放平台 API（8081，API Key 鉴权）                |
| `packages/db`     | `@hono-elplus-admin/db`        | 共享 Drizzle Schema 与 MySQL 连接池                     |
| `packages/shared` | `@hono-elplus-admin/shared`    | 前后端共用类型、错误码（`BIZ_CODE`）与纯工具            |
| `packages/api`    | `@hono-elplus-admin/api`       | OpenAPI 契约与类型出口                                  |
| `scripts/`        | —                              | 跨平台 TS 工程脚本（`node --experimental-strip-types`） |

## 3. 按需查阅路由（Progressive Disclosure）

| 任务类型                             | 必读文档 / Skill                                                                                                                                                                                                 |
| :----------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 安装 / 启动 / 环境配置               | 根 [README.md](README.md)；命令以根 `package.json` 与本文常用命令为准                                                                                                                                            |
| 模板定位 / 兼容策略                  | 根 [README.md](README.md)，以该入口为准                                                                                                                                                                          |
| 业务契约 / 运行边界                  | [开发者文档索引](docs/README.md)与[运维手册](docs/operations.md)                                                                                                                                                 |
| 前端 UI / 视觉样式 / 组件外观        | 根 [设计系统](DESIGN.md)（Element Plus 官网采样的视觉参考）；结合项目现有主题与组件样式使用                                                                                                                      |
| 新功能 / 较大架构改动                | 项目 Skill 的 [SDD 流程](.agents/skills/project-conventions/references/sdd-workflow.md)与[双文档规范](.agents/skills/project-conventions/references/design-spec.md)                                              |
| 分支协作 / 提交 / 发布               | 人工阅读 [Git 协作与发布手册](docs/project/git-workflow.md)；AI 另读项目 Skill 的 [Git 执行约束](.agents/skills/project-conventions/references/git-workflow.md)                                                  |
| AI 文档职责 / 上下文预算             | 项目 Skill 的 [SDD 流程与文档职责](.agents/skills/project-conventions/references/sdd-workflow.md)                                                                                                                |
| 规则覆盖归属 / 实现快照 / 后台任务   | 项目 Skill 的 [AI 盘点记录](.agents/skills/project-conventions/records/ai-review.md)（按需读取，状态需核对代码）                                                                                                 |
| 项目编码红线 / 代码组织 / 实施边界   | [项目约束 Skill](.agents/skills/project-conventions/SKILL.md)                                                                                                                                                    |
| 后端 API / 认证 / 审计 / DB / 初始化 | 项目 Skill 的 [后端长期边界](.agents/skills/project-conventions/references/backend.md)                                                                                                                           |
| 前端页面 / 路由 / 状态 / HTTP / 交互 | 项目 Skill 的 [管理端前端边界](.agents/skills/project-conventions/references/frontend.md)                                                                                                                        |
| API 契约 / OpenAPI / 共享类型与工具  | 项目 Skill 的 [契约与共享边界](.agents/skills/project-conventions/references/contracts-shared.md)                                                                                                                |
| 安全评审 / 新增能力信任边界          | [模板安全基线](docs/security-baseline.md)                                                                                                                                                                        |
| 框架专项能力                         | `.agents/skills/` 下对应 Skill（`drizzle`、`better-auth-best-practices`、`vue-best-practices`、`pinia`、`vite`、`pnpm`、`turborepo`、`monorepo-management`、`web-design-guidelines`）；`hono` 使用会话可用 Skill |

## 4. 不可违背的硬红线

1. **SDD 闭环**：新功能先确认项目 Skill `records/` 中的 `<name>-design.md` 与 `<name>-implementation-plan.md`，再改代码；完成后将有效契约并入长期手册，阶段文档按授权清理，不保留 `features` 目录。
2. **单向依赖**：`apps/web` 严禁引入 `@hono-elplus-admin/db`；`packages/shared` 严禁反向依赖 `packages/db` 或 `apps/*`。
3. **目录分层与跨平台大小写**：代码、文档、测试、SQL 严禁混放同一目录（按业务域与职责归位）；TS/脚本统一 `kebab-case`，Vue 组件 `PascalCase` 或 `index.vue`，修改大小写必须用 `git mv`。
4. **工具与分支**：统一使用根级 `oxlint` + `oxfmt`（不引入 ESLint/Prettier）；本地开发分支禁止直接推送远端，统一合入 `main` 后推送 `origin/main`。
5. **规则作用域**：模板定位与兼容策略见根 [README.md](README.md)；通用代码、安全与协作规范按上述专项入口读取。
