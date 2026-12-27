### 接入说明

本文档提供 **PureAdmin RESTful Management API**（基于 Hono + OpenAPI 3.1）的完整接口规范，涵盖身份认证与会话、用户管理、角色管理、接口权限管理、菜单与动态路由、系统监控与日志以及仪表盘与个人中心。

##### 开始之前需要完成的工作

- 确认目标环境服务地址与可用账号（管理员或已分配角色权限的业务账号）。
- 确认当前角色已具备对应页面的菜单/按钮权限与服务端接口权限。
- 如需通过浏览器访问本交互文档或下载 OpenAPI 3.1 规范文件，请先准备好管理员分发的文档访问密码（如需完全关闭内部 API 文档与 `llms.txt` 入口，可将环境变量 `ENABLE_DOCS` 设为 `false` / `0` / `off`）。

##### 接入流程

- **统一路径前缀**：全部业务接口挂载在 `/api/v1` 下，遵循标准 RESTful 资源命名规范（支持 `GET`、`POST`、`PUT`、`PATCH`、`DELETE`）。
- **数据编码与时间**：请求与响应正文均采用 `application/json; charset=utf-8`；所有时间戳字段统一采用 ISO 8601 UTC 格式（如 `2026-12-24T08:30:00.000Z`）。
- **认证与鉴权**：除登录、注册与令牌刷新外，其余接口均需在请求头携带 `Authorization: Bearer <accessToken>`；服务端中间件同时校验登录态、Redis 在线会话、角色接口权限及关键操作按钮权限。
- **在线调试**：可先调用登录接口获取 `accessToken`，再填入页面右侧「身份验证」的 `BearerAuth` 输入框即可直接在线调试所有受保护接口（凭证仅保存在当前浏览器本地）。

##### 核心业务模块

- **认证与会话**：登录签发会话 `POST /api/v1/auth/sessions`、2FA 二次验证 `POST /api/v1/auth/sessions/two-factor`、自助注册 `POST /api/v1/auth/registrations`、刷新访问令牌 `POST /api/v1/auth/tokens`、退出当前会话 `DELETE /api/v1/auth/sessions/current`。
- **用户管理**：分页查询与新建用户 `GET /api/v1/users`、`POST /api/v1/users`，单条详情、更新、删除、批量删除、重置密码与重置 2FA（`/api/v1/users/{id}`、`/api/v1/users/{id}/password`、`/api/v1/users/{id}/two-factor`）。
- **角色管理**：分页查询与新建角色 `GET /api/v1/roles`、`POST /api/v1/roles`，获取可分配角色选项 `GET /api/v1/roles/options`，角色详情、更新、删除、菜单首页授权与接口权限授权（`/api/v1/roles/{id}`、`/api/v1/roles/{id}/menus`、`/api/v1/roles/{id}/api-permissions`）。
- **接口权限管理**：查询接口目录与可配置角色 `GET /api/v1/api-permissions`、`GET /api/v1/api-permissions/roles`，新增、查看与更新接口定义 `POST /api/v1/api-permissions`（`/api/v1/api-permissions/{id}`）。
- **菜单与路由**：查询全部菜单 `GET /api/v1/menus`、角色授权菜单树 `GET /api/v1/menus/options`、新增菜单 `POST /api/v1/menus`、同级拖拽排序 `PUT /api/v1/menus/order`、单条维护（`/api/v1/menus/{id}`）及拉取当前用户动态路由 `GET /api/v1/routes`。
- **系统监控与日志**：查询在线会话 `GET /api/v1/online-users` 与单条强退（`/api/v1/online-users/{id}`）、登录日志 `GET /api/v1/login-logs` 与删除清空（`/api/v1/login-logs/batch`、`/api/v1/login-logs`）、系统操作日志 `GET /api/v1/system-logs` 与详情/删除/清空（`/api/v1/system-logs/{id}`、`/api/v1/system-logs/batch`、`/api/v1/system-logs`）。
- **仪表盘与个人中心**：首页服务卡片 `GET /api/v1/dashboard/cards`、地图点位 `GET /api/v1/dashboard/map-points`，个人信息查询、编辑与改密 `GET /api/v1/profile`、`PATCH /api/v1/profile`、`PUT /api/v1/profile/password`，以及个人 2FA 状态查询、初始化绑定、校验启用、关闭与恢复码重置（`/api/v1/profile/two-factor*`）。
