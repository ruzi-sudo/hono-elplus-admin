# hono-elplus-admin

`hono-elplus-admin` 是一个基于 **Pure Admin** 体系重构的全栈后台管理系统。项目保留了 Pure Admin 在前端工程、动态路由、权限菜单和管理后台交互上的成熟设计，同时将后端替换为基于 **Hono** 的 TypeScript API 服务，使前后端共享统一的 TypeScript 工程体验。

项目目标是提供一个更轻量、更安全、更易二次开发的管理后台基础工程，适合作为 RBAC 权限后台、系统监控后台、业务运营后台或中小型 SaaS 管理端。

## 核心特点

- **基于 Pure Admin 重构**：沿用 Vue Pure Admin 的后台布局、权限菜单、动态路由与 Element Plus 组件体系，清理演示模块，默认启用 HTML5 History 路由模式，内置简体中文 / 繁体中文 / 英文三语国际化。
- **前后端全 TypeScript**：前端 Vue 3 + TypeScript，后端 Hono + TypeScript，结合 `@hono/zod-openapi` 与 Zod 统一维护接口 Schema、运行时校验与 OpenAPI 3.1 文档。
- **单角色三层 RBAC 与越权防护**：每个用户关联唯一角色，内置页面/按钮权限（`sys_role_pages`）、服务端中间件强制校验的接口权限（`sys_api_permissions`）以及角色首页配置；非管理员仅可在严格低于自身权限的范围内管理用户与角色，权限回收或角色变更时自动吊销关联会话。
- **Better Auth + Redis 双校验与会话治理**：访问令牌（Bearer）与后端托管的 `HttpOnly + SameSite=Strict` 刷新 Cookie 双重协同；支持用户级单点登录、同浏览器重开/重登自动回收遗留旧会话、在线用户区分「活跃中 / 休眠可续期」状态与单条强退。
- **菜单同级拖拽排序**：菜单管理页支持鼠标拖拽句柄、整行拖拽及键盘重排，严格隔离父菜单与子菜单层级（按钮类型不可拖拽），保存后实时刷新侧边栏与动态路由顺序。
- **生产级安全加固与集中常量管理**：内置登录/注册/续期/改密/文档访问多维 Redis 限流、Cookie 请求 CSRF 校验、Scalar/OpenAPI 单密码认证、日志敏感字段脱敏、可信代理 IP 解析与生产 Redis 密码强校验；服务端配置型常量集中维护在 `apps/server/src/common/constants.ts`。
- **MySQL + Drizzle & Docker 一键启动**：使用 Drizzle ORM 维护数据库 Schema 与类型，提供集成 MySQL 与 Redis 的 Docker 本地开发环境及完整增量迁移 SQL。

## 技术架构

### 前端

- Vue 3 / TypeScript / Vite
- Element Plus / Pure Admin 组件体系
- Pinia / Vue Router 5（HTML5 History 模式）
- Vue I18n（`zh-CN` / `zh-TW` / `en`）
- Axios 请求封装
- SCSS / Tailwind CSS v4

### 后端

- Hono on Bun / TypeScript
- `@hono/zod-openapi` / Zod
- Drizzle ORM / MySQL
- Redis（在线会话凭证、过期监听、多维限流）
- Better Auth Session Token（Bearer 认证 + HttpOnly 刷新 Cookie）
- OpenAPI 3.1 / Scalar API Reference（中文交互文档 + 公开 `llms.txt` + 文档单密码认证）

### 工程化

- Bun Workspaces / Turborepo
- Oxlint / Oxfmt / ESLint（Vue 模板 + Tailwind v4）/ Stylelint
- Node.js 原生测试运行器（`node --test` + `tsx`）

### 工程结构

```text
hono-elplus-admin/
├── apps/
│   ├── web/                          # 前端管理端（Vue 3 + Element Plus + Pure Admin）
│   ├── server/                       # 后台管理 API 服务（Hono on Bun + Drizzle + Better Auth + Redis，默认 8080）
│   │   ├── docs/                     # 模块化中文接入指南（overview / authentication / error-handle / llms）
│   │   ├── drizzle/                  # Drizzle ORM 结构迁移脚本（0000 ~ 0004）
│   │   └── src/
│   │       ├── common/               # 集中配置常量(constants.ts)、CSRF、文档认证、OpenAPI、llms.txt 与公共 Schema
│   │       ├── middlewares/          # 认证、RBAC、请求日志、系统审计日志中间件
│   │       ├── routes/               # 按资源划分的 RESTful /api/v1 路由、Schema 与处理器
│   │       └── service/              # 业务服务、会话吊销与 IP 解析
│   └── open-api/                     # 对外公共开放 API 服务（Hono on Bun + HMAC-SHA256 + Redis 防重放，默认 8081）
│       ├── docs/                     # 开放平台模块化中文指南（overview / authentication / error-handle / llms）
│       └── src/
│           ├── common/               # 常量、HMAC-SHA256 签名验签、开放文档开关、Scalar 3.1 与 llms.txt
│           ├── middlewares/          # 签名鉴权、失败惩罚限流、分级 IP/AppKey 限流、Scope、日志脱敏与错误处理
│           ├── routes/               # 公开与受保护 /open/v1 路由（health / meta / announcements / echo）
│           └── service/              # 可信客户端 IP 解析与 Redis 原子 Nonce 防重放
├── packages/
│   ├── config/                       # 共享 ESLint / TypeScript 配置
│   ├── database/                     # 共享 MySQL / Drizzle 数据库连接封装
│   └── redis/                        # 共享 Redis 连接、在线会话状态/凭证与限流封装
├── test/                             # 单元测试（test/server、test/web、test/packages、test/open-api）
├── docker/
│   ├── Dockerfile                    # 集成 MySQL + Redis 的开发容器镜像
│   ├── docker-compose.yml            # 本地基础服务编排（MySQL 3308 / Redis 6381）
│   ├── init.sql                      # MySQL 首次初始化表结构与基础种子数据
│   └── migrations/                   # 已有数据库的增量 SQL 迁移脚本
├── manage-docker.ps1                 # Windows Docker 管理脚本
├── up-docker.sh                      # Linux/macOS Docker 启动脚本
└── README.md
```

## 已实现功能

- **认证与会话**：用户名密码登录/退出、强口令校验、自助注册（生产环境默认关闭）、HttpOnly 刷新令牌续期、用户级单点登录、同浏览器重开/重新登录自动清理遗留会话
- **首页仪表盘**：统计卡片与地图数据展示
- **在线用户监控**：在线会话列表（展示「活跃中 / 休眠可续期」状态）、单条强制下线、过期会话自动清理
- **用户管理**：用户 CRUD、单角色分配、单点登录开关、启用/停用、重置密码（强制吊销既有会话）
- **角色管理**：角色 CRUD、菜单/按钮权限配置、角色默认首页配置、内置角色保护与非管理员严格权限子集限制
- **菜单管理**：菜单/按钮 CRUD、启用/停用、多级动态路由、同级行拖拽与键盘排序（父子层级隔离、按钮不可拖拽，实时刷新侧边栏顺序）
- **接口权限管理**：接口目录维护、按模块/方法/状态筛选、跨页全选授权与未保存提醒、按钮级权限与服务端 403 强校验
- **日志审计**：登录日志（含 IP 与公网归属地解析）、系统操作日志（敏感字段与 Header 脱敏、请求/响应详情查看、批量删除与清空）
- **个人中心**：个人资料编辑与密码修改（带限流与全端会话吊销，头像由用户名首字符生成）
- **通用能力**：列表服务端排序、无权限页面原地 `403` 提示、简繁英三语切换、Docker 一键初始化基础服务

## 快速开始

### 环境要求

- Node.js `>= 22.22.1`
- Bun `>= 1.4.0`
- Docker / Docker Compose

### 安装依赖

```bash
bun install
```

### 准备环境变量

从模板复制本地开发配置（优先加载 `.env.dev`，不存在时回退到 `.env`）：

```bash
cp .env.example .env.dev
```

请至少修改以下配置：

- `BETTER_AUTH_SECRET`：替换为至少 32 个字符的随机密钥；
- `DOCS_PASSWORD`：访问 Scalar / OpenAPI 文档所需的单密码（未配置时文档接口返回 `503`）；
- `DB_PORT=3308` / `REDIS_URL=redis://127.0.0.1:6381`（使用下方默认 Docker 编排时需与映射端口一致）。

### 启动基础服务

```bash
docker compose -f docker/docker-compose.yml up -d
```

也可以使用根目录辅助脚本：

- Windows：`.\manage-docker.ps1 start`（支持 `start` / `restart` / `stop` / `status` / `logs`）
- Linux / macOS：`./up-docker.sh`

### 启动开发环境

```bash
bun dev
```

等待终端同时输出 Vite 访问地址和后端 `[Server] Running on ...` 后再打开页面。

默认访问地址：

- 前端：`http://localhost:8848`
- 后端管理 API：`http://localhost:8080`
- 后端管理 OpenAPI 文档：`http://localhost:8080/api/v1/docs`
- 对外公共开放 API：`http://localhost:8081/open/v1`
- 对外开放 API 文档：`http://localhost:8081/open/v1/docs`

### 常用命令

```bash
bun dev                                           # 同时启动前端、管理后端与开放 API 开发服务
bun run build                                     # 构建所有工作区包
bun run test                                      # 运行 test/ 下的全部单元测试
bun run test:server                               # 仅运行管理后端测试
bun run test:open-api                             # 仅运行开放 API 安全与契约测试
bun run test:web                                  # 仅运行前端测试
bun run test:packages                             # 仅运行共享包测试
bun --filter @hono-elplus-admin/redis test        # 构建并运行 Redis 包单元测试
bun run typecheck                                 # 全仓库 TypeScript / vue-tsc 类型检查
bun run lint                                      # Oxlint / ESLint / Stylelint 检查
bun run lint:oxlint                               # 全仓库 Oxlint 静态与安全规则检查
bun run lint:format                               # 全仓库 Oxfmt 格式校验
bun run format                                    # 使用 Oxfmt 格式化代码
bun run db:check:dev                              # Drizzle Schema 检查
bun run db:generate:dev                           # 生成 Drizzle 迁移
bun run db:migrate:dev                            # 执行 Drizzle 迁移
bun run db:studio:dev                             # 启动 Drizzle Studio
```

## 默认账号

```text
超级管理员：admin / admin123
普通用户：common / admin123
```

## 环境配置与常量管理

### 关键环境变量

本地开发优先读取根目录 `.env.dev`，不存在时回退 `.env`，Shell 或容器显式传入的环境变量优先级最高（完整模板见 `.env.example`）：

| 变量名 | 默认值 / 示例 | 说明 |
| :-- | :-- | :-- |
| `PORT` / `VITE_PORT` | `8080` / `8848` | 后端与前端端口；前端代理自动读取同一份配置中的 `PORT` |
| `VITE_ROUTER_HISTORY` | `h5` | 前端路由模式，默认 HTML5 History（支持 `h5` 或 `h5,<base>`） |
| `DB_HOST` / `DB_PORT` / `DB_USER` / `DB_PASSWORD` / `DB_NAME` | `127.0.0.1` / `3306`（Docker 为 `3308`） | MySQL 连接配置 |
| `DB_LOG` | `false` | Drizzle SQL 日志开关；默认关闭，生产环境强制禁用以防泄露绑定参数 |
| `REDIS_URL` / `REDIS_PASSWORD` | `redis://127.0.0.1:6379`（Docker 为 `6381`） | Redis 连接地址与密码；**生产环境强制要求密码**（`REDIS_PASSWORD` 或 URL 内嵌密码） |
| `ACCESS_TOKEN_TTL_SECONDS` / `REFRESH_TOKEN_TTL_SECONDS` | `86400` / `604800` | 访问令牌（24h）与刷新令牌（7d）有效期（秒） |
| `BETTER_AUTH_SECRET` / `BETTER_AUTH_URL` | 至少 32 位随机串 / `http://127.0.0.1:${PORT}` | Better Auth 会话签名密钥与基础地址 |
| `CORS_ORIGINS` | 开发态默认 `localhost`/`127.0.0.1` 的 `8848` 与 `VITE_PORT` | 允许跨域与 Cookie CSRF 校验的前端 Origin 白名单（逗号分隔）；生产环境默认空 |
| `ALLOW_PUBLIC_REGISTRATION` | 开发态 `true`，生产态 `false` | 是否允许公开自助注册 |
| `ENABLE_DOCS` / `DOCS_PASSWORD` | 开发态开启，生产态关闭 | 控制内部 Scalar / OpenAPI / `llms.txt` 文档总开关（支持 `true`/`1`/`yes`/`on` 开启、`false`/`0`/`no`/`off` 关闭，非法值按关闭处理；关闭后全部文档入口返回 `404`）与访问密码 |
| `TRUST_PROXY` / `TRUST_PROXY_HOPS` | `false` / `1` | 反向代理（Nginx / LB / CDN）部署时设为 `true` 并指定代理层数，用于安全提取真实客户端 IP、归属地与 HTTPS 协议 |
| `OPEN_API_PORT` / `OPEN_API_ENABLE_DOCS` | `8081` / 开发态开启，生产态关闭 | `apps/open-api` 独立开放服务端口与 Scalar/`llms.txt` 文档开关（支持 `true/1/yes/on` 与 `false/0/no/off`，非法值关闭） |
| `OPEN_API_CORS_ORIGINS` / `OPEN_API_TRUST_PROXY` | 空（默认拒绝跨域）/ `false` | 开放 API 浏览器跨域白名单（禁用 `*` 与 `credentials`）及独立反代 IP 提取开关 |
| `OPEN_API_TIMESTAMP_SKEW_SECONDS` / `OPEN_API_APPS_JSON` | `300` / 空（Fail-Closed） | HMAC-SHA256 签名允许时间偏移窗（30-900 秒）及合作方应用凭证列表（含 `appKey`、≥32 位非占位 `secret`、`scopes`、`allowedIps`、`rateLimitPerMinute`） |

### 服务端配置常量

非密钥类的默认配置统一集中在 `apps/server/src/common/constants.ts`（附中文注释），便于一站式调整：

- 服务端口、在线用户巡检周期、API 前缀、CORS 请求头与 HSTS 配置
- 密码最小/最大长度、bcrypt 轮数、会话有效期与刷新 Cookie 路径
- 登录、注册、续期、修改个人密码及文档认证的限流阈值与窗口
- 分页默认值/上限、批量删除上限（`100`）、菜单排序上限（`500`）与内置受保护角色
- 控制台与审计日志截断上限、递归脱敏字段及敏感 Header 清单
- 客户端公网 IP 归属地缓存 TTL、条目上限、超时与反向代理最大跳数

## 数据库与迁移

首次启动空数据卷时，Docker 会自动执行 `docker/init.sql` 创建表结构并导入基础账号、菜单、按钮和接口权限。

已有数据库升级时，表结构变更可通过 `bun run db:migrate:dev` 执行 `apps/server/drizzle/0000~0004_*.sql`（Drizzle 迁移），完整种子/权限增量脚本请**按文件名时间顺序**执行 `docker/migrations/*.sql`，切勿删除数据卷重建：

| 迁移脚本 | 变更内容 |
| :-- | :-- |
| `20260827_add_role_home_page.sql` | 角色表增加默认首页字段 `home_page_id` |
| `20260831_add_better_auth_rbac.sql` | 引入 Better Auth 认证表与基础 RBAC 结构 |
| `20261120_add_api_permissions.sql` | 引入 `sys_api_permissions` 与 `sys_role_api_permissions` 接口权限表 |
| `20261124_remove_legacy_menus.sql` | 清理历史下线演示菜单及其角色授权、首页引用 |
| `20261124_add_api_permission_management.sql` | 新增「系统管理 → 接口权限管理」菜单与接口定义 |
| `20261126_add_api_permission_button_permissions.sql` | 为接口权限管理页补充按钮级权限并默认授予超级管理员 |
| `20261126_remove_avatar.sql` | 移除用户表头像字段（改为由用户名首字符生成） |
| `20261222_restful_api_permissions.sql` | 将接口权限目录升级为标准 RESTful `/api/v1` 方法与路径 |
| `20261223_add_detail_api_permissions.sql` | 补充用户、角色、菜单与接口权限的详情查询接口授权 |
| `20261223_add_single_session_and_online_session_id.sql` | 用户表增加 `single_session` 单点登录开关，在线用户表增加 `session_id` |
| `20261223_i18n_menu_button_titles.sql` | 将菜单与按钮标题迁移为多语言 i18n Key |
| `20261224_single_role_per_user.sql` | 切换为单角色模型（迁移至 `sys_users.role_id`，移除 `sys_user_roles` 及废弃接口权限） |
| `20261224_add_menu_order_api_permission.sql` | 新增同级菜单排序接口权限 `api:menu:reorder`（`PUT /menus/order`）并授权给 `admin` |

示例执行命令：

```bash
mysql -h 127.0.0.1 -P 3308 -u root -p hono_elplus_admin \
  < docker/migrations/20261224_add_menu_order_api_permission.sql
```

### 权限模型说明

- **单角色绑定**：`sys_users.role_id` 关联唯一角色，内置 `admin` / `common` 角色受保护。
- **页面与按钮权限**：由 `sys_role_pages` 承载，在「角色管理」中维护；角色首页 `sys_roles.home_page_id` 必须指向该角色已授权的启用页面。
- **接口级权限**：由 `sys_api_permissions` 与 `sys_role_api_permissions` 承载，在「接口权限管理」中维护，服务端路由中间件强制校验，缺少接口授权返回 `403`。
- **越权与会话隔离**：非管理员仅可管理权限严格低于自身的角色及下级用户，页面权限被收回后原地展示 `403` 页；角色权限变更、角色调整、改密或停用用户时自动吊销相关会话（含休眠可续期会话）。

## API 文档

通过环境变量 `ENABLE_DOCS` 统一控制内部 API 文档开关（支持 `true`/`1`/`yes`/`on` 开启、`false`/`0`/`no`/`off` 关闭，大小写不敏感；未配置时非生产环境默认开启、生产环境默认关闭；无法识别的非法值默认按关闭处理）。关闭后 `/api/v1/docs`、`/api/v1/docs/login`、`/api/v1/docs/openapi.json`、`/api/v1/docs/llms.txt` 与 `/api/v1/llms.txt` 全部返回 `404`。开启状态下，Scalar 交互文档与 OpenAPI JSON 需配置 `DOCS_PASSWORD` 才能访问；面向 AI Agent 的 `llms.txt` 公开免密码访问：

```text
登录入口：      http://localhost:8080/api/v1/docs/login
Scalar 文档：   http://localhost:8080/api/v1/docs
OpenAPI JSON：  http://localhost:8080/api/v1/docs/openapi.json
下载 OpenAPI：  http://localhost:8080/api/v1/docs/openapi.json?download=1
LLMs 文本规范： http://localhost:8080/api/v1/docs/llms.txt（免密码公开；兼容 /api/v1/llms.txt、/api/v1/docs/llm.txt）
```

- 浏览器访问 `/api/v1/docs` 会自动跳转至单密码登录页，登录通过后签发 8 小时 `HttpOnly` 文档会话 Cookie；Scalar 采用简体中文界面、`alternate` 主题与 `modern` 布局，内置模块化中文接入指南与在线 `BearerAuth` 调试；
- 自动化脚本或接口工具可直接通过 HTTP Basic Auth（用户名留空，密码填 `DOCS_PASSWORD`）获取或下载 `openapi.json`；
- AI Agent / 命令行工具可直接免密码拉取 `/api/v1/docs/llms.txt`（支持跨域 `Access-Control-Allow-Origin: *`，不含任何密码或敏感凭据）；
- 全部业务接口遵循 RESTful `/api/v1` 规范（标准 HTTP 状态码 `200`/`201`/`204`/`4xx`/`5xx`，成功响应统一为 `{ data }` 或 `{ data, pagination }`，错误响应统一为扁平 `{ code, message }`，时间统一为 ISO 8601 UTC 字符串）。
