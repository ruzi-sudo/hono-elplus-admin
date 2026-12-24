# hono-elplus-admin

`hono-elplus-admin` 是一个基于 **Pure Admin** 体系重构的全栈后台管理系统。项目保留了 Pure Admin 在前端工程、动态路由、权限菜单和管理后台交互上的成熟设计，同时将后端替换为基于 **Hono** 的 TypeScript API 服务，使前后端都以 TypeScript 作为主要开发语言。

项目目标是提供一个更轻量、更清晰、更容易二次开发的管理后台基础工程，适合用作 RBAC 后台、系统监控后台、业务运营后台或中小型 SaaS 管理端。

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

### 前端

- Vue 3
- TypeScript
- Vite
- Element Plus
- Pinia
- Vue Router
- Pure Admin 组件体系
- Axios 请求封装
- SCSS / Tailwind CSS v4

### 后端

- Hono
- TypeScript
- `@hono/zod-openapi`
- Zod
- Drizzle ORM
- MySQL
- Redis
- Better Auth Session Token（Bearer 认证）
- OpenAPI / Scalar API Reference

### 工程化

- pnpm Workspace
- Turborepo
- ESLint / Prettier / Stylelint

### 工程结构

```text
hono-elplus-admin/
├── apps/
│   ├── web/                    # 前端管理端，Vue 3 + Element Plus + Pure Admin
│   └── server/                 # 后端 API 服务，Hono + Drizzle + Better Auth + Redis
├── packages/
│   ├── config/                 # 共享 ESLint / TypeScript 配置
│   ├── database/               # 共享 MySQL / Drizzle 数据库连接封装
│   └── redis/                  # 共享 Redis 连接、在线凭证与限流封装
├── test/                       # 单元测试目录（按 test/server、test/web 分模块组织）
├── docker/
│   ├── Dockerfile              # 集成 MySQL + Redis 的开发容器镜像
│   ├── docker-compose.yml      # 本地基础服务编排（MySQL 3308 / Redis 6381）
│   ├── init.sql                # MySQL 首次初始化表结构和基础数据
│   └── migrations/             # 已有数据库的增量 SQL 迁移脚本
├── manage-docker.ps1           # Windows Docker 管理脚本
├── up-docker.sh                # Linux/macOS Docker 启动脚本
└── README.md
```

## 已实现功能

- 用户名密码登录与退出
- 用户注册
- Better Auth Session Token（Bearer）认证与刷新
- Redis 登录态双校验、过期事件监听与在线状态清理
- 仪表盘首页（统计卡片与图表）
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

### 安装依赖

```bash
pnpm install
```

### 启动基础服务

```bash
docker compose -f docker/docker-compose.yml up -d
```

也可以使用根目录提供的辅助脚本：

- Windows：`.\manage-docker.ps1 start`（支持 `start` / `restart` / `stop` / `status` / `logs`）
- Linux / macOS：`./up-docker.sh`

### 启动开发环境

```bash
pnpm dev
```

等到终端同时显示 Vite 的访问地址和后端的 `[Server] Running on ...`，再打开前端。只有 Vite 就绪不代表 API 已经开始监听。

默认访问地址：

- 前端：`http://localhost:8848`
- 后端：`http://localhost:8080`
- OpenAPI 文档：`http://localhost:8080/api/v1/docs`

### 常用命令

```bash
pnpm dev                # 同时启动前后端开发服务
pnpm build              # 构建所有子包
pnpm test               # 运行 test/ 下的单元测试
pnpm typecheck          # 全仓库 TypeScript 类型检查
pnpm lint               # ESLint / Prettier / Stylelint 检查
pnpm db:check:dev       # Drizzle Schema 检查
pnpm db:generate:dev    # 生成 Drizzle 迁移
pnpm db:studio:dev      # 启动 Drizzle Studio
```

## 默认账号

```text
管理员：admin / admin123
普通用户：common / admin123
```

## 环境配置

本地开发优先读取根目录 `.env.dev`，不存在时回退到 `.env`。后端会从该文件读取数据库、Redis、Token 有效期和 Better Auth 密钥等配置；Shell 或容器显式传入的环境变量优先级更高。可从 `.env.example` 复制配置模板，`BETTER_AUTH_SECRET` 必须替换为至少 32 个字符的随机密钥；`BETTER_AUTH_URL` 可选，未配置时默认回退到 `http://127.0.0.1:${PORT}`。

常用调试与安全开关：

- `DB_LOG`：默认关闭 Drizzle SQL 日志打印；非生产环境如需调试 SQL 可显式设为 `true`（生产环境强制关闭，避免打印会话令牌等绑定参数）。
- `ENABLE_DOCS`：OpenAPI 文档在非生产环境默认开启，生产环境默认关闭；生产环境如需开启，显式配置 `ENABLE_DOCS=true`。
- `TRUST_PROXY` / `TRUST_PROXY_HOPS`：生产环境部署在 Nginx / 负载均衡 / CDN 反向代理之后时，必须设置 `TRUST_PROXY=true` 并按实际代理层数设置 `TRUST_PROXY_HOPS`（默认 `1`），服务端才会安全提取真实客户端公网 IP、归属地与 HTTPS 协议；直连公网部署时保持 `TRUST_PROXY=false` 即可直接使用连接源 IP。

本地开发时需要确认 MySQL 和 Redis 配置与 `docker/docker-compose.yml` 保持一致（Docker 默认端口映射为 MySQL `3308:3306`、Redis `6381:6379`，数据库名默认 `hono_elplus_admin`）。

前端开发代理使用同一份配置中的 `PORT` 连接后端。若默认端口被其他项目占用，请在 `.env.dev` 中调整 `PORT` 和 `VITE_PORT`，再重启前后端；不要复用其他项目的 API。

## 数据库与初始化

初始化 SQL 位于：

```text
docker/init.sql
```

`docker/init.sql` 仅用于空数据卷首次初始化。已有数据库升级时，必须按文件名顺序执行 `docker/migrations/*.sql`，不要通过删除数据卷重新初始化。

当前权限模型分为三层：

- 页面权限：`sys_role_pages`，同时承载菜单和按钮权限。
- 接口权限：`sys_api_permissions` 与 `sys_role_api_permissions`，由服务端路由中间件强制校验。
- 角色首页：`sys_roles.home_page_id`，必须指向该角色已授权的启用页面。

已有数据库升级到接口权限模型时，执行：

```bash
mysql -h 127.0.0.1 -P 3308 -u root -p hono_elplus_admin \
  < docker/migrations/20261120_add_api_permissions.sql
```

如果旧库仍显示上游、租户、工作台、对账等已下线菜单，使用同样的命令执行 `docker/migrations/20261124_remove_legacy_menus.sql`，然后刷新页面。迁移会清除这些菜单的角色授权和首页引用；右上角的账户设置入口不受影响。

已有接口权限表的数据库，继续执行 `docker/migrations/20261124_add_api_permission_management.sql`，新增「系统管理 → 接口权限管理」入口和接口定义，不覆盖已有角色授权。新入口默认授予超级管理员。

接口权限管理页的「新增接口」和「保存授权」按钮使用按钮级权限；已有数据库执行 `docker/migrations/20261126_add_api_permission_button_permissions.sql`，并默认授予超级管理员。

在「角色管理」配置菜单、按钮和角色首页，在「接口权限管理」为角色配置具体的 HTTP 方法和路径。两处保存互不覆盖；页面或按钮可见不代表有权调用接口，缺少接口授权时服务端返回 HTTP 403。

用户头像由用户名的第一个字符生成，系统不提供头像上传或修改接口，也不在用户信息接口中返回头像字段。已有数据库执行 `docker/migrations/20261126_remove_avatar.sql` 后，会删除用户表头像字段、头像内容和相关权限。

升级到 RESTful `/api/v1` 接口规范时，已有数据库需按顺序执行 `docker/migrations/20261222_restful_api_permissions.sql` 与 `docker/migrations/20261223_add_detail_api_permissions.sql`，将 `sys_api_permissions` 中的方法与路径更新为标准 REST 资源格式（如 `GET /users`、`PATCH /users/:id`、`PUT /roles/:id/menus`、`GET /menus/:id`、`GET /api-permissions/:id`），并保留现有角色授权。

接口权限页面支持按角色、接口名称/路径/编码、所属模块、HTTP 方法和授权状态筛选；「全选当前筛选结果」作用于全部匹配项，跨页保留勾选。修改后可撤销，切换角色或离开页面会提醒未保存内容。`admin`/`common` 内置角色的接口授权仅超级管理员可编辑；普通管理员只能在其自身权限范围内管理用户和角色（禁止越权管理更高权限账号或内置 `admin` 账号）；页面权限被撤销后，访问原页面路径将在后台框架内展示 `403` 无权限页，不会自动跳转到首页。超级管理员可维护接口定义，已分配的接口不允许改动请求方法或路径。

升级到单角色用户模型时，已有数据库需执行 `docker/migrations/20261224_single_role_per_user.sql`（或 Drizzle 迁移 `0004_single_role_per_user.sql`），将用户角色关系迁移到 `sys_users.role_id` 并移除 `sys_user_roles` 关联表与废弃的 `/users/:id/roles` 接口权限。

该文件包含：

- 业务用户表（`sys_users`，通过 `role_id` 关联唯一角色）与 Better Auth 认证表（`auth_users`、`auth_sessions`、`auth_accounts`、`auth_verifications`）
- 角色表（`sys_roles`）
- 菜单/页面表（`sys_pages`）与角色菜单关联表（`sys_role_pages`）
- 接口权限表（`sys_api_permissions`）与角色接口权限关联表（`sys_role_api_permissions`）
- 在线用户表（`sys_online_users`）
- 登录日志表（`sys_login_logs`）、系统操作日志表（`sys_system_logs`）及详情表（`sys_system_log_details`）
- 系统配置表（`sys_configs`）
- 基础 `admin` / `common` 账号
- 基础菜单、按钮和接口权限数据

## API 文档

非生产环境（或配置 `ENABLE_DOCS=true`）下，后端启动后可访问：

```text
Scalar 文档界面：http://localhost:8080/api/v1/docs
OpenAPI 3.1 JSON：http://localhost:8080/api/v1/docs/openapi.json
```

接口遵循 RESTful `/api/v1` 规范（标准 HTTP 状态码 `200`/`201`/`204`/`4xx`/`5xx`，统一响应结构 `{ data }`、`{ data, pagination }` 以及扁平错误结构 `{ code, message }`（`code` 为对应 HTTP 状态码整数），ISO 8601 UTC 时间戳），由 Hono + `@hono/zod-validator` / `@hono/zod-openapi` 定义生成，便于调试和后续前后端协作。

## 项目定位

这个项目不是单纯的 Pure Admin 模板拷贝，而是在其前端管理端基础上做了业务化整理：

- 删除演示性质较强的模块
- 补齐真实后端 API
- 加入 Redis 登录态管理
- 用 Hono 重建后端服务
- 用 Drizzle 维护数据库类型
- 统一前后端 TypeScript 开发体验

适合作为一个可继续扩展的现代 TypeScript 全栈后台管理系统。
