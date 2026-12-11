# hono-elplus-admin

基于 **Vue 3 + Element Plus + Hono** 的 TypeScript 全栈后台模板，沿用 Pure Admin 的布局与组件体系。

- **权限管理**：用户、角色、菜单、按钮与服务端接口授权。
- **认证与数据**：Better Auth、Redis 登录态、MySQL + Drizzle。
- **独立服务**：管理端、内部 API、API Key 鉴权的开放平台。
- **异步任务**：Redis 持久队列，支持独立 Worker 或与 API 合并运行。
- **工程化**：pnpm Workspace、Turborepo、契约检查、自动化测试与 Changesets。

## 快速开始

需要 Node.js `>= 22.22.1`、pnpm `>= 11`，并启动 Docker / Docker Compose。

```bash
pnpm install
pnpm dev:setup
pnpm dev
```

管理端：<http://127.0.0.1:8848>，API 文档：<http://127.0.0.1:8080/api/docs>。

本地默认管理员为 `admin` / `admin123`，建议初始化时自定义密码。已有账号和数据不会被重复初始化覆盖；已有数据库使用迁移，不要重放初始化 SQL。

## 文档

| 内容     | 入口                                                        |
| -------- | ----------------------------------------------------------- |
| 使用指南 | [功能、命令、环境配置与安全边界](docs/project-guide.md)     |
| 项目协作 | [分支、Changesets 与版本发布](docs/project/git-workflow.md) |
| 测试验证 | [测试指南](docs/testing.md)                                 |
| 部署运维 | [配置、迁移、备份与恢复](docs/operations.md)                |
| 全部文档 | [文档索引](docs/README.md)                                  |

人工文档放 `docs/`，协作流程等非业务规范放 `docs/project/`；AI 执行规则与记录放项目 Skill，入口见 [AGENTS.md](AGENTS.md)。

## 部署模式

- 分拆部署：`docker/docker-compose.prod.yml`；开放 API 和 Worker 分别叠加 `docker/docker-compose.openapi.yml`、`docker/docker-compose.worker.yml`。
- 合并部署：`docker/docker-compose.all.yml`，单个应用容器承载 Web、管理 API、开放 API 和 Worker；MySQL、会话 Redis 与队列 Redis 仍是外部依赖。
- Worker 可独立扩容；合并服务设置 `WORKER_ENABLED=false` 时，必须同时部署 Worker。
- 队列 Redis 使用 `QUEUE_REDIS_URL`，生产应启用认证、持久化和容量告警；定时计划按 UTC 执行。
- FC Web Function 只运行 HTTP 应用；Worker 和定时调度须使用常驻容器或平台调度。

生产 Compose 已提供；阿里云自动发布与部署尚未实现。仪表盘仍使用演示数据，模板不内置多租户或数据范围隔离。

## 模板定位与扩展边界

本仓库面向二次开发，不是已确定业务与部署方案的成品。当前技术选型和示例默认值不替集成方决定注册政策、数据范围、外部数据处理商或生产拓扑。

- 调整内部契约时同步当前调用方与测试；不保留仅服务于已废弃版本的别名或适配分支。公开 API 按实际外部消费者评估兼容性，不能假设可同步升级。
- 保护既有数据、已应用迁移和仍有职责的数据关联；模板定位不构成重建数据库或删除历史的授权。
- 未实现的能力可以保留设计门槛和扩展规范；不因当前没有消费者而删除安全规则，也不因此提前建设实现。
- 长期契约、设计理由、适用条件和迁移限制应持续维护；临时执行过程与过时方案按文档生命周期清理，不能仅因功能完成就删除有效依据。
