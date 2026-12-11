# 项目使用指南

基于 **Vue 3 + Element Plus + Hono** 的 TypeScript 全栈后台模板。沿用 **Pure Admin** 的布局、动态路由与组件体系，提供真实后端 API、RBAC 权限、登录态管理和独立开放平台服务。

适合二次开发业务运营后台、系统管理后台或中小型 SaaS 管理端；不内置多租户与数据范围隔离。

[快速开始](#快速开始) · [常用命令](#常用命令) · [环境配置](#环境配置) · [协作与发布](project/git-workflow.md) · [运维手册](operations.md) · [全部文档](README.md)

## 文档导航

| 你要做什么                 | 阅读位置                                                                     |
| -------------------------- | ---------------------------------------------------------------------------- |
| 安装并启动项目             | 本页「快速开始」                                                             |
| 配置环境、部署、迁移与恢复 | [运维手册](operations.md)                                                    |
| 协作开发、管理版本与发布   | [Git 协作与发布流程](project/git-workflow.md)                                |
| 编写测试、验证接口和页面   | [测试指南](testing.md)                                                       |
| 查阅开发者契约             | [开发者文档索引](README.md)                                                  |
| 使用 AI 辅助开发           | [AGENTS.md](../AGENTS.md) 与项目 Skill `.agents/skills/project-conventions/` |

面向人的流程与手册放 `docs/`；AI 执行规则、实施计划、记录和模板放 Skill，避免混用。

## 核心特点

- **基于 Pure Admin 重构**：沿用 Vue Pure Admin 的后台布局、权限菜单、动态路由和 Element Plus 组件体系，并清理演示功能，保留更贴近业务系统的骨架。
- **前后端全 TypeScript**：前端 Vue 3 + TypeScript，后端 Hono + TypeScript，接口 schema、业务服务、数据库 schema 都统一在 TS 生态内维护。
- **Hono 后端架构**：使用 Hono 构建轻量 API 服务，结合 `@hono/zod-openapi` 和 Zod 做接口定义、参数校验和 OpenAPI 文档生成。
- **Element Plus 管理端**：前端基于 Vue 3、Vite、Pinia、Element Plus 和 Pure Admin 组件体系构建。
- **RBAC 三层权限模型**：内置用户、角色、菜单、按钮权限、角色首页配置、动态路由，以及由服务端中间件强制校验的接口级权限控制。
- **Better Auth + Redis 登录态管理**：基于 Better Auth Session Token（Bearer）与 Redis 在线凭证双校验，支持在线用户管理、强制下线以及基于 Redis 过期事件的在线态自动清理。
- **MySQL + Drizzle**：使用 Drizzle ORM 维护数据库 schema 与类型，数据库使用 MySQL。
- **Docker 本地环境**：提供 MySQL、Redis 和初始化 SQL，便于快速启动本地开发环境。

## 技术架构

| 层级       | 技术栈                                                                                  |
| ---------- | --------------------------------------------------------------------------------------- |
| 管理端     | Vue 3、Vite、Element Plus、Pinia、Vue Router、Pure Admin、Axios、SCSS / Tailwind CSS v4 |
| API        | Hono、Zod、`@hono/zod-openapi`、Better Auth、Scalar                                     |
| 数据与会话 | MySQL、Drizzle ORM、Redis                                                               |
| 工程与质量 | TypeScript、pnpm Workspace、Turborepo、oxlint / oxfmt、Node 测试运行器、Playwright      |
| 版本管理   | Changesets、Conventional Commits、Git hooks、GitHub Actions                             |

### 工程结构

```text
hono-elplus-admin/
├── apps/
│   ├── web/                    # 前端管理端，Vue 3 + Element Plus + Pure Admin
│   ├── server/                 # 内部管理后台 API，Better Auth + RBAC
│   ├── openapi/                # 第三方开放平台 API，API Key 鉴权
│   ├── all/                    # HTTP、静态资源与可选 Worker 合并入口
│   └── worker/                 # 独立常驻任务消费者
├── packages/
│   ├── api/                    # OpenAPI 契约与生成类型
│   ├── typescript-config/      # workspace 共享的 TypeScript 继承配置
│   ├── db/                     # 共享 Drizzle Schema 与 MySQL 连接池
│   ├── queue/                  # BullMQ 投递、计划与消费运行时
│   └── shared/                 # 共享类型、校验、错误码与纯工具
├── docker/
│   ├── docker-compose.yml      # 官方 MySQL 8.0 / Redis 独立服务（3308 / 6381）
│   ├── docker-compose.prod.yml # 生产服务编排与独立服务镜像
│   ├── mysql/                  # MySQL 配置与初始化基线 init.sql
│   ├── *.Dockerfile            # Server/OpenAPI/Web/Worker/All 镜像
│   └── web.nginx.conf          # 静态站点与 API 反向代理
├── scripts/                    # 跨平台 TS 工程脚本（初始化、数据库、契约与质量门禁）
├── docs/                       # 人工阅读的协作、契约、测试与运维文档
├── .agents/skills/             # AI 执行规则、计划、记录与模板
├── tests/                      # 工程脚本测试与跨端 E2E
├── AGENTS.md                   # 项目协作与规范导航
├── DESIGN.md                   # UI 视觉参考
└── README.md
```

数据库增量迁移位于 `apps/server/drizzle/`；各包测试位于对应的 `tests/`。

配置按消费者归位：仓库级工具保留根入口；共享 TypeScript 配置通过 `@hono-elplus-admin/typescript-config` 继承；Vite、PostCSS、Stylelint、Drizzle 等应用配置留在所属应用。共享代码按 `api/`、`logging/`、`errors/`、`validation/`、`env/` 分责。

## 已实现功能

- 用户名密码登录与退出
- 用户注册（`/api/register` 默认关闭；显式开启后创建启用用户并绑定 common 角色）
- Better Auth Session Token（Bearer）认证与刷新
- Redis 登录态双校验、过期事件监听与在线状态清理
- 仪表盘首页（统计卡片与图表，目前为静态演示数据，尚未接入业务统计）
- 在线用户列表与强制下线
- 用户管理 CRUD 与密码重置
- 角色管理 CRUD、菜单/按钮授权与角色首页配置
- 菜单管理 CRUD、多级动态路由与启用/停用
- 接口权限管理（接口目录维护、角色接口授权、按钮级权限与服务端 403 强校验）
- 列表服务端排序
- 登录日志与系统操作日志（含请求/响应详情查看、删除与清空）
- 个人信息编辑与个人密码重置（头像由用户名首字符生成）
- Docker 一键初始化 MySQL 和 Redis

## 快速开始

### 环境要求

- Node.js `>= 22.22.1`
- pnpm `>= 11`
- Docker / Docker Compose

### 1. 安装依赖

```bash
pnpm install
```

### 2. 初始化本地环境

```bash
pnpm dev:setup
```

首次初始化会在 `apps/web`、`apps/server`、`apps/openapi` 和 `docker` 生成各自 `.env`，启动本地 MySQL/Redis 并创建管理员。已有应用配置和数据会保留；外部数据库使用 `pnpm dev:setup --db=external`。`.local/` 保存初始化状态、Turbo 缓存与任务日志、Playwright 报告与测试附件，以及本地 Docker MySQL/Redis 数据。

后续维护使用根目录提供的辅助脚本：

- 检查所选配置与依赖连接：`pnpm dev:setup doctor`
- Docker 管理（跨平台）：`pnpm docker up`（支持 `start` / `up` / `restart` / `stop` / `down` / `status` / `logs` / `reset`）

### 3. 启动开发环境

```bash
pnpm dev
```

等到终端同时显示 Vite 的访问地址和后端的 `[Server] Running on ...`，再打开前端。只有 Vite 就绪不代表 API 已经开始监听。

若缺少应用 `.env`，可运行 `pnpm dev:setup --skip-docker --skip-seed` 仅生成配置和随机密钥，不启动 Docker 或创建账号；已有配置不会覆盖。`BETTER_AUTH_SECRET` 至少 32 个字符，不要使用固定默认密钥。

本地开发默认仅监听 `127.0.0.1`，不会暴露到局域网；生产 API 保留 `0.0.0.0` 监听以兼容容器网络。

管理 API 在所有启动模式下先检查 MySQL 登录与查询、Redis PING，全部通过后才监听；失败会输出脱敏原因并非零退出，不自动启动容器或初始化数据库。Node watch 模式会等待文件变化后重试，修复依赖后也可重启开发命令。OpenAPI 当前不依赖 MySQL/Redis，不额外探测它们。

默认访问地址：

| 服务              | 地址                             |
| ----------------- | -------------------------------- |
| 管理端            | <http://127.0.0.1:8848>          |
| 管理后台 API      | <http://127.0.0.1:8080/api>      |
| 管理后台 API 文档 | <http://127.0.0.1:8080/api/docs> |
| 开放平台 API      | <http://127.0.0.1:8081>          |
| 开放平台 API 文档 | <http://127.0.0.1:8081/docs>     |

首次管理员默认用户名为 `admin`，本地未指定密码时为 `admin123`；建议初始化时自定义密码，登录后立即修改。已有管理员不会被重复初始化重置密码。

### 常用命令

```bash
pnpm dev                # 启动管理端、内部 API 与开放平台开发服务
pnpm build              # Web 构建；后端源码类型检查
pnpm typecheck          # 全仓库 TypeScript 类型检查
pnpm lint               # 根级 oxlint 检查
pnpm format --check .   # 根级 oxfmt 格式检查
pnpm check              # 包边界、lint、格式与全仓库类型检查
pnpm test               # 工程脚本与各包测试
pnpm boundaries:check   # 包依赖边界检查
pnpm api:check          # 两套契约生成漂移及消费者检查（不改文件）
pnpm test:integration   # 独占 Docker MySQL/Redis 集成验收
pnpm test:e2e           # 隔离 runner --e2e：登录、退出、匿名拦截与内置业务页面
pnpm db check           # Drizzle 迁移一致性检查
pnpm db generate        # 生成 Drizzle 迁移
pnpm db init            # 严格空库初始化并登记显式基线（已有库拒绝）
pnpm db migrate         # 应用数据库迁移
pnpm db seed            # 初始化管理员
pnpm db studio          # 启动 Drizzle Studio
pnpm api:gen server     # 生成内部 API 契约类型（默认目标）
pnpm api:gen openapi    # 生成开放平台契约类型
```

契约生成默认从运行中的服务读取；可追加 `--offline` 从应用导出。修改默认端口后，在线生成需通过 `SERVER_OPENAPI_URL` / `OPENAPI_SPEC_URL` 指定契约地址。接口变更后先运行两端 `pnpm api:gen <server|openapi> --offline` 并审查生成文件；`api:check` 在临时目录重新生成、格式化并比较当前文件，不依赖 Git 工作区是否干净，也不会覆盖待审查的生成更新。

## CI、版本与部署

| 环节                 | 当前配置                                                                                             |
| -------------------- | ---------------------------------------------------------------------------------------------------- |
| CI                   | main/dev 的推送与 PR 执行契约、静态检查、测试、构建、隔离集成与 Chromium E2E，并验证五种生产镜像构建 |
| PR 检查              | 校验 Conventional Commits 风格的 PR 标题                                                             |
| 版本管理             | main 推送后，通过质量门禁再由 Changesets 管理版本 PR、版本号、Changelog 与 Git Tag                   |
| Docker 部署          | 提供生产 Compose 与五种 Dockerfile；三种部署组合见运维手册，由维护者执行部署                         |
| 阿里云自动发布与部署 | **待实现**；计划默认关闭，显式开启且必要配置齐全后才执行，不影响未配置用户的 CI                      |

当前未配置自动推送镜像、npm 发布或自动上线。完整协作、版本评审、发布恢复与 main 回流 dev 流程见 [协作与发布手册](project/git-workflow.md)。

CI 与 Release 复用 `.github/workflows/quality.yml`，Release 依赖质量任务成功。配置存在不代表实际运行通过。集成与 E2E 需要 Docker，E2E 还需匹配版本的 Playwright Chromium；测试不得连接既有业务库。

## 初始化账号

SQL 不创建任何用户。`pnpm dev:setup` 调用 seed 创建管理员，默认用户名 `admin`；本地未指定密码时使用 `admin123`，建议首次即自定义。不会自动创建 `common` 用户。

## 环境配置

每个应用维护自己的 `.env.example` 与 `.env*`，不向父目录查找，不从 `.local` 加载。实际环境文件由 Git 忽略，示例只保存字段说明和占位值。Server 与 OpenAPI 使用 `dotenv` 的标准解析器，Web 使用 Vite；应用仍自行控制目录隔离、测试隔离和进程变量优先级。All 合并入口内部将 `APP_ENV_DIR` 指向自身应用目录，避免加载子应用本地配置；部署约定见运维手册。

| 运行端           | 常规约定                                                                        |
| ---------------- | ------------------------------------------------------------------------------- |
| Web              | 沿用 Vite 原生 `.env`、`.env.local`、`.env.<mode>` 和 `--mode`；进程变量优先    |
| Server / OpenAPI | 默认读取各应用 `.env`，进程变量优先；`NODE_ENV` 控制运行行为                    |
| 测试             | `NODE_ENV=test`，后端不读取本地 `.env`，测试入口直接注入隔离配置                |
| 部署             | 平台注入变量；需要指定文件时使用 Node 原生 `--env-file` 或 Compose `--env-file` |

setup 只生成各目录 `.env`，不引入额外模式选择器。后端不复制 Vite 的分层规则；`APP_ENV_DIR` 用于合并入口内部目录隔离，不作为业务环境模式选择器。生产可无环境文件；配置加载后仍校验必填字段与合法值。

`BETTER_AUTH_SECRET` 至少 32 字符；setup 首次生成随机数据库密码、认证密钥和开放平台 Key。数据库密码只协调新建的 Server/Docker 配置；已有配置保持不变，修改连接参数时同步对应责任目录。

本地开发时需要确认 MySQL 和 Redis 配置与 `docker/docker-compose.yml` 保持一致（Docker 默认端口映射为 MySQL `3308:3306`、Redis `6381:6379`，数据库名默认 `hono_elplus_admin`）。

Web 私有 `API_PROXY_TARGET` 决定开发代理目标（默认 `http://127.0.0.1:8080`），不读取后端配置。Server `PORT`、OpenAPI `OPENAPI_PORT`、Web `VITE_PORT` 分别由各应用管理。只将可公开的 `VITE_*` 暴露给浏览器；Web 环境值在构建时生效，后端在启动时读取。增加应用时，新增该应用的 `.env.example` 与字段校验即可，无需扩充全仓字段大全。

环境模板位于各应用和 `docker/.env.example`。本地基础设施读取 `docker/.env`；生产 Compose 从进程或 `--env-file` 注入所需变量，分别传递给对应服务，部署步骤见[运维手册](operations.md)。本地默认项目名 `hono-elplus-admin`，生产默认 `hono-elplus-admin-prod`。多副本使用标准 `COMPOSE_PROJECT_NAME` 与独立宿主端口隔离；本地 Docker 数据路径固定在当前仓库 `.local/docker/`，切换项目名不迁移或隔离这两个目录，多副本必须使用独立仓库目录。

原 `infra` 容器升级与数据目录切换前，先按运维手册确认旧 Compose 项目和命名卷。现在本地数据使用仓库 `.local/docker/mysql/` 与 `.local/docker/redis/` 绑定挂载；检测到旧命名卷时 `pnpm docker up` 会拒绝启动，避免新建空数据目录后误认为旧数据丢失。先备份、停机并显式迁移，禁止自动删除旧卷；详细步骤见运维手册。

旧 `.local/.env*` 与根环境模板已移除，不提供旧加载规则；重新执行 setup 生成新文件即可。已有外部数据库的真实配置应直接填写对应应用文件，禁止对既有库重放初始化基线。

扩展边界：当前后端镜像携带 workspace 源码和运行依赖，`build` 执行类型检查且不生成无消费者的 `dist`。数据库包每进程维护一个连接池，由应用完成环境加载并负责关闭；增加第二数据库时再引入独立客户端。同域多套管理端需使用独立 hostname，现有身份 Cookie 不按端口隔离。新增部署应用时，同步增加 Dockerfile、镜像 CI 和需要的契约生成目标。

Web 默认同源 `/api` 反代；只部署管理端时可执行生产 Compose 的 `up -d --build server web`，无需启动 OpenAPI。自定义部署可替换 Nginx 配置；默认配置使用 Docker DNS 延迟解析上游，缺失开放平台不会阻止 Web 启动。Web 构建缓存包含应用环境文件与公开进程配置；开发后端任务透传进程配置，Web 单独限制公开配置和代理字段。

## 数据库与初始化

初始化 SQL 位于：

```text
docker/mysql/init.sql
```

`docker/mysql/init.sql` 是当前初始化基线，包含角色、菜单和权限，不含账号或演示日志；本地 Docker 仅在空数据卷首次初始化时导入。自定义 `DB_NAME` 由 MySQL 入口选择，SQL 不固定 `USE`。外部空库配置 Server 数据库变量后依次执行 `pnpm db init`、`pnpm db seed`。已有数据库使用 `pnpm db migrate`，不要删卷重建。

历史 Drizzle 链从依赖 `sys_roles` 的增量 `0000` 开始，不适合直接在空库执行 migrate。`pnpm db init` 严格要求空库，导入当前基线，并使用 `readMigrationFiles` 的真实 hash 登记截至显式 `0002_remove_avatar` 的迁移；未来迁移不会自动标记为已应用。已有库（包括手工导入过基线的库）会被拒绝，需核对结构与 journal 后人工接管，不能随意登记。DDL 失败不会自动删表；保留现场，按[运维手册](operations.md)处理。

当前权限模型分为三层：

- 页面权限：`sys_role_pages`，同时承载菜单和按钮权限。
- 接口权限：`sys_api_permissions` 与 `sys_role_api_permissions`，由服务端路由中间件强制校验。
- 角色首页：`sys_roles.home_page_id`，必须指向该角色已授权的启用页面。

已有数据库升级前先备份，并核对 `apps/server/drizzle/` 的迁移记录与当前表结构，再执行 `pnpm db migrate`。历史手工 SQL 路径已不再提供；无迁移记录的旧库需要先确认基线，不能直接重放初始化 SQL。

在「角色管理」配置菜单、按钮和角色首页，在「接口权限管理」为角色配置具体的 HTTP 方法和路径。两处保存互不覆盖；页面或按钮可见不代表有权调用接口，缺少接口授权时服务端返回 HTTP 403。

用户头像由用户名的第一个字符生成，系统不提供头像上传或修改接口，也不在用户信息接口中返回头像字段。已有数据库的头像字段变更应按 Drizzle 迁移记录处理。

接口权限页面支持按角色、接口名称/路径/编码、所属模块、HTTP 方法和授权状态筛选；「全选当前筛选结果」作用于全部匹配项，跨页保留勾选。修改后可撤销，切换角色或离开页面会提醒未保存内容。admin/common 内置角色的接口授权同样可编辑；超级管理员可维护接口定义，已分配的接口不允许改动请求方法或路径。

该文件包含：

- 业务用户表（`sys_users`）与 Better Auth 认证表（`auth_users`、`auth_sessions`、`auth_accounts`、`auth_verifications`）
- 角色表（`sys_roles`）与用户角色关联表（`sys_user_roles`）
- 菜单/页面表（`sys_pages`）与角色菜单关联表（`sys_role_pages`）
- 接口权限表（`sys_api_permissions`）与角色接口权限关联表（`sys_role_api_permissions`）
- 在线用户表（`sys_online_users`）
- 登录日志表（`sys_login_logs`）、系统操作日志表（`sys_system_logs`）及详情表（`sys_system_log_details`）
- 系统配置表（`sys_configs`）
- 基础 `admin` / `common` 角色（不创建同名账号）
- 基础菜单、按钮和接口权限数据

## API 文档

后端启动后访问：

```text
http://localhost:8080/api/docs
```

接口由 Hono + Zod OpenAPI 定义生成，便于调试和后续前后端协作。内部 API 的 JSON 契约位于 `/api/docs/openapi.json`；开放平台文档与 JSON 契约分别位于 8081 服务的 `/docs`、`/docs/openapi.json`。

功能契约见[开发者文档索引](README.md)，人工协作见[协作与发布手册](project/git-workflow.md)，AI 执行入口见 [AGENTS.md](../AGENTS.md)，UI 视觉参考见 [DESIGN.md](../DESIGN.md)。

## 项目定位

本仓库作为可二次开发的模板维护：源码、配置和契约以当前版本为准，不保留仅服务于旧版本的别名、协议降级或适配分支。调整契约时同步当前调用方与测试。数据库中的必要关联、现有数据保护与迁移恢复仍须保留，不能仅凭名称包含 `legacy` 删除实际业务关系。

用户名为 2–64 字符；新建和修改密码至少 6 字符、最多 72 UTF-8 字节。登录与旧密码验证保留完整输入，不截断已有密码。前端仅在 HTTP 401 时清理身份，403、依赖故障和网络错误保留登录态。

模板定位及扩展策略以根 [README.md](../README.md#模板定位与扩展边界) 为准，Skill 维护 AI 开发方法与技术边界。功能落地后，持续维护使用说明、契约、设计理由、适用条件和迁移限制；临时执行记录可按需归档或经授权清理。清理前逐项确认有效内容已有明确去向，不因功能完成或当前无消费者就删除未来扩展规范。

这个项目不是单纯的 Pure Admin 模板拷贝，而是在其前端管理端基础上做了业务化整理：

- 删除演示性质较强的模块
- 补齐真实后端 API
- 加入 Redis 登录态管理
- 用 Hono 重建后端服务
- 用 Drizzle 维护数据库类型
- 统一前后端 TypeScript 开发体验

适合作为一个可继续扩展的现代 TypeScript 全栈后台管理系统。

### 当前待完善项

| 项目           | 当前状态                                                                                              |
| -------------- | ----------------------------------------------------------------------------------------------------- |
| 首页与演示接口 | 首页使用静态图表数据；`get-card-list`、`get-map-info` 仍返回演示数据，业务接入时需替换                |
| 接口目录管理   | 支持新增、修改、停用与授权，尚无删除接口                                                              |
| 契约类型覆盖   | 用户、角色、菜单、监控与个人信息传输类型派生 OpenAPI；认证复用运行时 Schema，动态路由视图模型独立维护 |
| 前端加载体积   | Element Plus 等全局加载仍需测量；以同一提交的新构建和浏览器基线评估，方法见测试指南                   |

现有自动化覆盖关键 API 业务及内置页面加载；表单的全部按钮交互、移动端、其他浏览器、生产部署和备份恢复演练仍需专项验收。

## 初始化行为与安全边界

- RBAC 只控制页面、按钮和接口访问，不包含租户隔离、部门数据范围或记录归属授权。二次开发必须在服务端实现相应数据访问检查。
- 开放平台目前使用 `OPENAPI_API_KEYS` 静态白名单，支持 `X-API-Key` 或 Bearer；空配置拒绝鉴权。未提供租户身份、接口 scope、配额或自动轮换管理。
- 注册接口默认关闭，前端注册入口隐藏不等于关闭注册。需要开放自助注册时显式设置 Server 的 `ENABLE_PUBLIC_REGISTRATION=true`，部署前确认审批、限流和默认角色策略。
- 登录记录默认只保存可信 IP，不向外部地址服务发送请求。需要地址补全时显式设置 `ENABLE_IP_GEOLOCATION=true` 并配置 `IP_GEOLOCATION_URL`（HTTPS 基址，响应使用 ipwho.is 的 success/country/region/city 字段），并评估供应商、隐私告知、出网和失败重试边界。
- 操作审计为进程内 best-effort 写入，进程退出或依赖故障可能丢失；日志支持授权删除与清空。不保证必达、不可篡改或满足合规要求，外部留存与告警由部署方负责。
- `pnpm dev:setup` 首次创建默认管理员：用户名 `admin`，默认密码 `admin123`；登录后立即修改。
- 可通过交互输入自定义密码；已有管理员不会被 Seed 重置密码。
- 同名普通用户或禁用用户会导致 seed 失败，不会静默授予管理员权限。
- 生产初始化拒绝 `admin123`；可通过 `SEED_ADMIN_PASSWORD` 或 setup 的 `--admin-password` 提供自定义密码。
- 初始化脚本不打印自定义密码，也不将密码写入 setup 状态文件。
- `.local/setup-state.json` 只保存所选配置、账号标识、步骤结果与时间。管理员密码由认证库保存为不可逆哈希，状态文件不能用于找回密码；重复初始化也不会重置已有密码。数据库连接密码和应用密钥位于所选环境文件，不复制到状态文件。
- `pnpm dev:setup check` 检查各目录配置的键完整性；`doctor` 使用 Server 配置检查依赖连接。
- 本地 Docker 依赖端口默认 MySQL `3308`、Redis `6381`，仅绑定 `127.0.0.1`；Compose 发布端口从 Docker 配置 `DB_PORT`、`REDIS_PORT` 读取，Server 连接使用自身的 `DB_PORT`、`REDIS_URL`，修改时需保持一致。Docker 仅支持本地 root 初始化，外部数据库选择 `--db=external`。
- `--force` 不覆盖已有环境文件或轮换密码；修改密码需显式协调数据库和配置。`reset` 仅清理状态，保留配置与数据；`--with-docker --confirm-delete-data` 才删除 `.local/docker/mysql/` 与 `.local/docker/redis/`，不会删除 `.local/` 中其他内容。
- `pnpm dev:setup doctor` 使用选定配置执行 MySQL 登录查询及 Redis PING，不把 TCP 可达当作初始化成功。
