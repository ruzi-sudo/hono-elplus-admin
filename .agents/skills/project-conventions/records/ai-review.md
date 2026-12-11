# 当前审查与待验收项

核对日期：2026-12-10。仅记录当前缺口和证据入口，不保留阶段流水。当前工作区含大量未提交变更；旧版本的通过结果不代表当前工作区全部通过。

| 范围 | 已有证据 | 待完成 |
| --- | --- | --- |
| 队列 | `packages/queue/tests/` 有校验/执行单测与 Redis 集成入口；先前聚焦运行通过 | Redis 重启、处理中强杀、业务副作用幂等、多副本计划、真实信号停机 |
| 合并运行 | `apps/all/tests/` 有入口测试；五种镜像和三种组合配置存在 | 最终工件构建与三种完整部署、静态资源/API/Worker 联动、端口占用与异步监听错误 |
| Worker 生命周期 | readiness 等待与协作取消已实现 | 启动 deadline 是否覆盖计划注册；当前实例健康；总停机期限与依赖关闭次序 |
| 配置隔离 | All 通过 `APP_ENV_DIR` 指定自身配置目录 | 进程覆盖、子应用隔离与测试跳过本地文件的运行回归 |
| 全量门禁 | `pnpm check`（12/12）、`pnpm test`（根 27/27 + 工作区 10/10）、`pnpm build`（5/5）、`pnpm docs:build` 已全部通过（`setup.ts`/`load-env.mjs` 改用 Node 原生 `parseEnv`，`docker-compose.openapi.yml` 已格式化，新增 VitePress 文档站） | 最终 CI 远端复核 |
| 运行时 | 宿主 Node 24.23.0；目标由 `.node-version` 指定 Node 22 | Node 22/Linux 最终工件、FC 测试函数及真实网络/端口验收 |
| DB 迁移 | 有快照回归与隔离 migration-check | 历史快照 13 个时间默认值及 3 个索引属性差异；操作注意见运维手册，不直接执行生成的 19 条 DDL |
| 性能 | 源码确认日志全字段读取、POST 查询审计和前端全局加载成本；开发库接近空库 | 固定资源、合成数据和真实负载前后对照；方案见测试指南，尚无吞吐收益结论 |
| 浏览器与依赖 | 已有 Chromium 登录/API/页面示例 | VXE/Cropper 等专项交互、全站可访问性及依赖维护/安全核查仍需按受影响范围验证 |
| 国际化与 API 契约 | 已迁移 msg / 可选 msgParams / 错误 data:null；api:check、全量 check/test/build 及 9 项隔离 E2E 通过 | 全站深色、窄屏完整覆盖待核对 |

## 后台任务归属

| 事项 | 执行位置与边界 |
| --- | --- |
| 操作审计 | `apps/server/src/middlewares/systemLog.ts`；进程内受追踪任务，主表/详情事务写入；失败记录事件，异常退出仍可能丢失 |
| 登录 IP 地址补全 | `auth.service.ts` / `ip.service.ts`；默认关闭，显式开启后进程内 best-effort，不影响已创建会话 |
| 在线会话清理 | `redis.service.ts` 与 Server runtime；过期订阅和周期维护补偿，不将 Pub/Sub 当可靠事件流 |
| 登录日志与凭证创建 | `auth.service.ts` 请求链内等待，不能为吞吐改成无人等待的副作用 |
| 持久任务 | `packages/queue` + `apps/worker` 或 All 内嵌消费；BullMQ 至少一次，不会自动接管上述审计和补全 |

规则入口：根 `AGENTS.md`；AI 流程与职责见 `references/sdd-workflow.md`；API/会话/数据见 `references/backend.md`；人工操作、部署与恢复见 `docs/operations.md`；验证方法见 `docs/testing.md`。规则存在、代码实现、局部通过、最终部署分别核验。
