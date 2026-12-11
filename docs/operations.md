# 运维手册

本手册覆盖常驻容器与阿里云函数计算 FC Web Function 部署。模板提供应用镜像和编排入口；生产 MySQL、Redis、TLS、备份、日志平台和告警由部署方配置与维护。执行前核对当前提交的 Compose、环境模板和迁移；文档不是生产验收证明。

工程命令要求 Node.js `>=22.x`、pnpm `>=11`；`pnpm dev:setup doctor` 使用同一 Node 22 基线并执行 MySQL 查询和 Redis PING。Docker Node 基础镜像及 CI 使用 `.node-version` 指定的 22.x 版本。后端生产镜像以 `NODE_ENV=production` 运行 workspace 源码；`build` 做类型检查，不生成独立部署用 dist。

### 可选部署：阿里云函数计算 FC

- 仅选择 FC 时，Server/OpenAPI 使用 Web Function + Custom Runtime + Node.js 22，不使用 Event Function handler 模式。
- HTTP 服务必须监听 `0.0.0.0:CAPort`；默认 `CAPort=9000`。生产部署时 `PORT` / `OPENAPI_PORT` 与 FC 的 `CAPort` 对齐。本地默认端口仅用于开发。
- FC 实例文件系统不承载持久数据。持久状态写入 MySQL、Redis 或对象存储；临时文件只写可丢弃临时目录。
- 应用日志输出 stdout/stderr，由 FC 日志服务采集。
- 使用 Serverless Devs `s local invoke` 验证 Custom Runtime 本地调用；之后仍须在测试函数验证启动、端口、依赖网络和 HTTP 路由。

## 本地独立基础服务与已有卷切换

- 本地 Compose 使用官方 `mysql:8.0`、`redis:8.12.2-alpine3.23`，分别管理生命周期；Redis 保留 AOF 和 `Ex` 过期通知。MySQL 保留字符集、时区、空目录 SQL 初始化。数据绑定在仓库 `.local/docker/mysql/` 与 `.local/docker/redis/`；默认回环端口 `3308` / `6381`。MySQL 暂不跨越 8.0 主版本，以兼容现有数据目录。
- 默认项目名为 `hono-elplus-admin`，生产为 `hono-elplus-admin-prod`。项目名控制 Compose 资源名称，但本地 MySQL/Redis 使用仓库固定绑定目录；不同项目名不会隔离本地数据。不得并行启动多个项目实例共享同一绑定目录。
- 新目录切换前，先检查现有 Compose 项目、容器挂载和命名卷；备份 MySQL 与 Redis，记录原卷名和可恢复性。工具仅检查实际 Compose 项目标签下 `_hono_elplus_admin_mysql_data` / `_hono_elplus_admin_redis_data` 结尾的旧卷；其他项目卷不阻断。发现当前项目旧卷时，会校验绑定目录的数据库持久化标记；未迁移时拒绝 `start`、`up`、`restart`。
- 确认备份可恢复后，停止旧服务，将 MySQL 与 Redis 数据分别迁入仓库 `.local/docker/mysql/`、`.local/docker/redis/`，保留原卷作为回滚副本。迁移需避免两个数据库进程同时操作同一数据；MySQL 版本与数据目录兼容性须先核对。校验 MySQL `ibdata1` 和 Redis RDB/AOF 文件存在后，脚本才允许在旧命名卷仍存在时启动。
- 校验新绑定目录内容与服务健康、执行 `pnpm dev:setup doctor` 后再恢复开发服务。旧卷需单独保留至恢复验收完成；本项目脚本不删除旧卷。
- `.local/docker/` 路径不随 Compose 项目名变化，多副本必须使用独立仓库目录，不能共享数据目录。`pnpm docker reset --confirm-delete-data` 执行 Compose `down` 后只删除这两个绑定目录；默认 `pnpm dev:setup reset` 保留数据。

## 本地产物与工具日志

- Turbo 文件缓存位于 `.local/turbo/cache/`；根目录 `dev`、`build`、`test`、`typecheck`、`check` 命令的结构化运行日志和任务输出日志位于 `.local/turbo/logs/`。任务结束后由包装脚本收拢各包任务日志；直接调用 `pnpm exec turbo` 不经过项目包装脚本。结构化日志可能包含任务输出，按本地敏感文件处理，不未经检查分享。
- Playwright HTML 报告位于 `.local/playwright-report/`，测试输出和失败附件位于 `.local/test-results/`。查看报告：`pnpm exec playwright show-report .local/playwright-report`。
- `pnpm clean` 清理构建产物和 Turbo 缓存，不删除运行日志、测试报告、Docker 数据或初始化状态。
- 应用运行日志统一写 stdout/stderr，不提供文件模式；FC 等部署平台应配置控制台采集。后台系统操作、登录审计数据写 MySQL。

## 生产配置与启动

1. 根据各应用 `.env.example` 准备平台注入变量或仓库外部署配置，限制文件读取权限，不提交、不输出完整配置。
2. 使用强随机 `BETTER_AUTH_SECRET` 和独立数据库账号，替换全部占位值；生产初始化不得使用 `admin123`。
3. MySQL 和 Redis 使用外部受控实例。容器内的 `127.0.0.1` 指向容器自身，不能用来连接宿主机依赖。配置内网可达地址、认证、网络访问控制及适用的传输加密，并验证实际连接。
4. 在仓库根目录使用平台注入，或通过 Compose `--env-file` 显式选择部署文件，再验证和启动。

```bash
docker compose --env-file /secure/hono-elplus-admin.env -f docker/docker-compose.prod.yml config --quiet
docker compose --env-file /secure/hono-elplus-admin.env -f docker/docker-compose.prod.yml up -d --build
```

若部署开放平台，在两条命令中均额外追加 `-f docker/docker-compose.openapi.yml`，并在受控环境配置 `OPENAPI_API_KEYS`。

PowerShell 同样可直接传入绝对配置路径。Compose 文件仅用于部署插值，不整体挂入两个服务；各服务只接收声明的职责变量。检查 Shell 中是否有覆盖文件值的旧变量。

Compose `config` 可检查展开结果，但可能显示密钥；仅在受控终端查看，不上传日志。日常优先使用 `config --quiet`。

Compose 插值要求以下变量非空：`DB_HOST`、`DB_PORT`、`DB_NAME`、`DB_USER`、`DB_PASSWORD`、`REDIS_URL`、`BETTER_AUTH_SECRET`、`BETTER_AUTH_URL`、`CORS_ORIGINS`。可完全通过进程注入，无需环境文件。非空校验不证明地址、凭证或安全策略有效，仍需服务校验与连接验证。

OpenAPI 默认不部署。需要开放平台时，两条配置/启动命令均追加 `-f docker/docker-compose.openapi.yml`；该叠加文件要求非空 `OPENAPI_API_KEYS`，应用仍校验有效密钥。

仅 Web 发布宿主机端口，Server/OpenAPI 只在容器网络中访问，监听端口固定为与 Nginx 上游一致的 `8080` / `8081`。Server 健康检查调用 `/api/ready` 探测实际依赖就绪，OpenAPI 调用 `/v1/health`；Web 通过 `depends_on: condition: service_healthy` 等待 Server 健康后启动，OpenAPI 为可选服务，按请求动态解析。这是启动依赖检查，不代表后续故障会自动停止 Web 或完成告警；持续监控仍由部署方负责。

## 异步任务与部署组合

| 模式                   | Compose 文件                                                                                                | 说明                                          |
| ---------------------- | ----------------------------------------------------------------------------------------------------------- | --------------------------------------------- |
| 全部合并               | `docker/docker-compose.all.yml`                                                                             | 一个应用进程承载 Web、Server、OpenAPI、Worker |
| HTTP 合并、Worker 独立 | `docker/docker-compose.all.yml` + `docker/docker-compose.worker.yml`                                        | 设置 `WORKER_ENABLED=false`                   |
| 完全拆分               | `docker/docker-compose.prod.yml` + `docker/docker-compose.openapi.yml` + `docker/docker-compose.worker.yml` | 四个服务分别扩容                              |

使用多个 `-f` 参数叠加文件；先执行 `config --quiet`，再以相同参数执行 `up -d --build`。MySQL、会话 Redis、队列 Redis 均由外部提供。合并配置模板见 `apps/all/.env.example`，Worker 模板见 `apps/worker/.env.example`。

- 源码运行：先构建 Web，再执行 `pnpm --filter @hono-elplus-admin/all start`；独立消费使用 `pnpm --filter @hono-elplus-admin/worker start`。Worker 热更新使用 `pnpm --filter @hono-elplus-admin/worker dev:worker`，不随默认 `pnpm dev` 自动启动。
- 合并入口内部设置 `APP_ENV_DIR` 为 `apps/all`，子应用只加载此目录的 `.env`，进程变量优先；不混入 Server/OpenAPI 自己的本地配置。
- 生产队列 Redis 使用私网、认证、持久化和 `noeviction`；建议与登录态 Redis 分实例。`QUEUE_PREFIX` 必须按环境隔离。
- 内置 `example.v1` 为无副作用示例，UTC 每小时计划使用固定标识注册；普通/延迟任务由 `enqueueTask` 投递，周期计划由 `scheduleTask` 注册。
- 失败任务最多保留 1000 条；成功任务最多保留 1000 条。清理后相同 jobId 可以再次入队，业务幂等不能只依赖队列去重。查询与人工重试使用 BullMQ 的 `getJob` / `getJobs` / `retry`，仅在受控运维代码中调用。
- 超时通过 AbortSignal 协作取消；处理器必须把信号传给支持取消的 IO。未返回的处理器继续占用执行槽，避免同进程提前重试；强制退出仍可能导致再次执行。
- Worker 健康检查确认 Redis 中存在队列消费者，不证明当前容器每项任务正常；持续监控积压、最老等待时间、失败、停滞任务和消费速率。
- 合并模式提供 `/health` 和 `/ready`；Worker 独立时合并就绪不证明 Worker 可用。FC 使用 HTTP 模式并关闭内嵌 Worker，另外部署常驻消费者。
- 回退前先停止新任务生产；保留队列和旧版本 payload 的兼容处理器。切换部署模式时使用相同命名空间，不删除 Redis 数据。

- 队列采用 BullMQ，至少一次执行；投递成功只表示 Redis 接受任务。业务处理器必须使用唯一约束、幂等键或条件更新抵御重复副作用。跨 MySQL 提交与 Redis 投递没有原子保证；业务要求提交后必达时另行设计 transactional outbox。
- 生产者与消费者均校验固定任务注册表及 payload Schema；序列化 payload 上限 64 KiB。任务名为版本化固定名称，禁止输入指定模块、函数、Redis key 或命令。jobId 仅允许 1–200 位字母、数字、下划线或连字符。
- `enqueueTask` 提供普通和延迟投递；`scheduleTask` 以稳定计划 ID 注册 UTC cron，同一 ID 更新计划，不补跑错过的周期。当前没有公开任务管理 API 或管理页面，也没有新增 MySQL 任务表。
- 任务日志仅包含审核后的任务名、jobId、requestId、状态、尝试次数与耗时；不得记录完整 payload、凭证或连接串。业务需要请求关联时将已校验的 requestId 纳入任务 Schema；当前投递函数没有独立 requestId 参数。

| 配置                         | 默认值与边界                                                               |
| ---------------------------- | -------------------------------------------------------------------------- |
| `QUEUE_REDIS_URL`            | 必填，`redis:` 或 `rediss:`；生产使用受控实例                              |
| `QUEUE_PREFIX`               | `hono-elplus-admin`；1–100 位字母、数字、下划线或连字符，环境间隔离        |
| `WORKER_ENABLED`             | 合并应用控制是否内嵌消费，具体默认值见其环境模板；独立 Worker 直接启动消费 |
| `WORKER_CONCURRENCY`         | 5，范围 1–100                                                              |
| `WORKER_TASK_TIMEOUT_MS`     | 30000，范围 100–300000 毫秒，协作取消                                      |
| `WORKER_SHUTDOWN_TIMEOUT_MS` | 15000，范围 100–300000 毫秒                                                |
| `QUEUE_MAX_ATTEMPTS`         | 3，范围 1–20，表示总执行次数；指数退避起始 1000 毫秒                       |
| `QUEUE_MAX_DELAY_MS`         | 86400000，范围 0–86400000 毫秒                                             |

三种部署组合尚需完整镜像运行、真实信号停机、Redis 重启、强杀恢复和多副本计划验收。Worker 当前健康检查只能证明队列有消费者；启动 deadline、当前实例健康与监听异步错误的边界尚待验证。验收场景见[测试指南](testing.md#异步运行时验收)。

## TLS、入口与代理

- Server 的 `CORS_ORIGINS` 与 OpenAPI 的 `OPENAPI_CORS_ORIGINS` 分别配置浏览器可信来源，逗号分隔。OpenAPI 默认空列表，不允许跨域读取；API Key 鉴权仍然必需，不应将服务端集成密钥放入公开前端。两者预检缓存均为 600 秒；修改来源策略后浏览器可能继续使用缓存至到期。
- Nginx 请求体上限为 3 MiB，客户端正文读取空闲超时为 15 秒；上游连接、发送及读取空闲超时分别为 5、20、20 秒。应用处理超时为 15 秒，Web 请求超时为 10 秒；这些超时不保证取消已经开始的数据库写入，写请求不得自动重试。Nginx 提前拒绝的请求可能返回原生错误页，消费者须能处理非 JSON 错误。
- Nginx 对符合类型和大小条件的响应启用 Brotli/gzip，包括 API JSON；部署入口应避免缓存身份相关 API 响应。涉及机密与攻击者可控内容同时反射的响应，需评估压缩侧信道并按路由关闭压缩。

- 在受控负载均衡器或反向代理终止 TLS，并自动续期和监控证书；应用编排本身不提供证书管理。外部入口转发到 Web HTTP 端口。
- 限制 Web 宿主机端口仅受控入口可达，避免绕过 TLS 直接访问。内部 API 不发布公网端口；防火墙和容器网络策略由部署方执行。
- Web 将 `/api/` 转发至 Server，将 `/openapi/` 转发至开放平台；直接服务文档路径分别是 `/api/docs`、`/docs`。Server Scalar 使用 `/api/docs/openapi.json`；开放平台使用相对 spec/server 地址适配 `/openapi/` 前缀。部署后仍需验证实际入口下的文档加载和调试请求。
- Web Nginx 的安全响应头、隐藏文件拒绝、客户端超时和请求体限制定义在 `docker/web.nginx.conf`。当前 Server 与 OpenAPI 应用 body limit 均为 2 MiB，应用 timeout 均为 15 秒；Nginx 请求体上限为 3 MiB（2–3 MiB 由应用返回 JSON 413，超过 3 MiB 返回代理原生 413），upstream 超时高于应用 timeout 并留回包余量。应用值调整时同步复核 Nginx 注释与本节，避免代理限制先行截断或意外放宽应用限制。Nginx `proxy_read_timeout` 表示等待上游连续数据的间隔，不是总处理时长。
- `add_header` 在设置了自身 `add_header` 的 location 不继承 server 级设置；静态缓存 location 需保留安全响应头。HSTS 应在已强制 HTTPS 的 TLS 终止层配置；真实客户端 IP 只在明确可信代理网络后配置，CORS 由应用维护。
- `BETTER_AUTH_URL` 使用实际 HTTPS 公共地址，`CORS_ORIGINS` 只列出可信前端来源。CORS 不提供身份认证，也不能阻止非浏览器请求。
- `TRUST_PROXY=true` 会信任代理头；当前不是逐跳 CIDR 信任列表。只有入口无法绕过且入口清除客户端伪造的 `X-Forwarded-For`、`X-Real-IP`、`CF-Connecting-IP`、`True-Client-IP` 等头并重建可信链时才开启。入口后的 Nginx 追加头不能替代边缘清洗；验证真实 IP 与伪造头测试后再用于限流或日志分析。
- Better Auth 的 `trustedProxyHeaders` 与 `TRUST_PROXY` 共用开关；保持 false 时以静态 `BETTER_AUTH_URL` 为准。打开前同样必须确保上游清洗 `X-Forwarded-Host`、`X-Forwarded-Proto` 且应用端口不能绕过入口。
- 生产 Compose 对应用容器启用只读根文件系统、非 root、删除 capabilities、no-new-privileges 和受限 `/tmp`。增加临时写入需求时只挂载明确目录并设置大小/权限；不得因此开放整个根文件系统。
- 模板安全设计的新增功能通用红线见 [模板安全基线](security-baseline.md)，包括上传/Webhook、SSRF、浏览器、依赖与全链路部署边界。
- `/api/register` 默认由服务端拒绝；显式 `ENABLE_PUBLIC_REGISTRATION=true` 后创建启用用户并绑定启用的 common 角色。部署方决定是否开放并配置入口限制。
- 登录 IP 补全默认关闭；`ENABLE_IP_GEOLOCATION=true` 时必须设置受控 `IP_GEOLOCATION_URL` HTTPS 基址（ipwho.is JSON 字段协议），请求附加公网 IP，禁止重定向。启用前确认供应商、隐私告知与出网责任。

## 初始化、迁移与升级

- 环境配置遵循根 README 的框架默认约定。数据库命令与依赖检查使用 Server `.env` 或进程变量，本地 Docker 使用自己的 `.env`。依赖就绪必须实际验证协议与认证，不能仅以 TCP 端口可达作为成功。
- 初始化 SQL 只创建表、角色、菜单与权限，不写用户、密码、用户绑定或演示日志。管理员由受控 Seed 事务创建，默认用户名 `admin`；首次自定义密码必须生效，已有管理员保留原密码，同名普通账号报冲突，不隐式提权。生产拒绝开发默认密码。
- `force` 保留已有配置和密钥；reset 默认保留环境文件与数据卷。保留卷时不得静默重生成数据库凭证，删数据需明确确认。Docker 密码只在运行时传入，不进构建参数；本地依赖端口仅绑定回环。
- 子进程失败不得记录初始化成功；跳过 Seed 或依赖检查只能报告实际完成范围，不能宣称已有可登录管理员。密码不写日志或状态文件。

| 场景           | 操作与验证                                                                                             |
| -------------- | ------------------------------------------------------------------------------------------------------ |
| 外部空库       | 确认目标为空，配置 Server 数据库变量后依次执行 `pnpm db init`、`pnpm db seed`；初始化 SQL 不创建管理员 |
| 已有库         | 先核对 Schema、已应用迁移与 `apps/server/drizzle/`；只执行适用的 `pnpm db migrate`，不重放初始化 SQL   |
| 无迁移记录旧库 | 先确认基线与迁移接管方案，在恢复副本演练；不得把空库验收结果直接用于旧库                               |
| 应用升级       | 固定提交、锁文件和镜像版本；对同一提交完成质量、契约、集成与浏览器门禁，备份后按迁移兼容顺序发布       |
| 发布后         | 检查存活、依赖就绪、登录/退出、匿名请求拒绝、授权访问及日志；保留发布版本与操作记录                    |

在受控运维工作目录运行数据库命令，由部署平台注入数据库变量。迁移与 Seed 使用同一目标配置，执行前确认目标库身份；运行账号和迁移账号按最小权限分开管理。

历史 Drizzle 链从依赖 `sys_roles` 的增量 `0000` 开始，直接对空库执行 `pnpm db migrate` 会失败。空库专用的 `pnpm db init` 导入当前 `docker/mysql/init.sql`，并使用 `readMigrationFiles` 计算的真实 hash 登记截至显式 `0002_remove_avatar` 的基线迁移；新增迁移不会自动登记，后续演进仍需执行 migrate。

`init` 严格拒绝已有库，包括已经手工导入基线但没有迁移 journal 的库。非空库先备份，在恢复副本核对实际结构、迁移内容和 journal，再制定人工接管方案；不得仅为让 migrate 通过而补登记。MySQL DDL 失败可能留下部分结构，初始化失败不会自动删表，也不能直接重试或清空现场；先查明已执行范围，再按授权恢复或修复。

历史快照与当前 Schema/初始化基线仍有已知差异：13 个时间列默认值，以及 `sys_configs`、`sys_roles`、`sys_users` 的三个查询索引唯一性属性；首次 generate 可能形成 13 条默认值修改和 3 组索引重建共 19 条 DDL。已有隔离基线测试不能证明真实部署库一致。生成前核对实际默认值、索引唯一性和 ON UPDATE，逐条审查 SQL；不改旧 SQL/hash、不伪造已执行登记，也不为消除元数据差异直接执行无业务需要的 DDL。相关验证入口为 Server 的 `tests/db/migration-snapshot.test.ts` 与 `tests/integration/migration-check.ts`。

删除、重命名、缩窄类型和新增约束需评估已有数据及旧实例。必要时先扩展、回填并验证，再切换消费者、退出旧实例，最后收缩。MySQL DDL 不能一概依赖事务回滚；应用镜像回退不等于数据库回退。

## 备份与恢复演练

- 部署方确定 RPO/RTO、负责人、备份频率、加密、异地副本、访问权限和保留期限；按 MySQL 实例能力配置一致性备份及时间点恢复。避免将密码放入命令行或日志。
- 迁移前确认最近备份可恢复，记录备份标识、数据库版本、Schema/迁移状态与目标提交。
- 定期恢复到隔离实例，验证表结构、关键数据、迁移状态及登录和授权流程；记录实际恢复时间与数据损失窗口，未演练的备份不视为恢复证明。
- Redis 涉及会话与在线凭证；故障或恢复可能要求重新登录。按实际持久化策略演练，不能只恢复 MySQL 就宣称会话状态一致。
- 事故恢复先限制写入并保留现场，再选择向前修复、兼容镜像回退或备份恢复；明确停机和数据损失影响。反向 SQL 无法找回已删除或转换丢失的数据，不得称为无损回滚。

## 环境加载与依赖部署

| 范围             | 运行约定                                                                                                 |
| ---------------- | -------------------------------------------------------------------------------------------------------- |
| Server / OpenAPI | 根 `scripts/load-env.mjs` 使用 `dotenv.parse`；进程变量优先，仅读取指定应用目录 `.env`，测试跳过本地文件 |
| 变量语法         | 不展开 `${VAR}`；解析器忽略无法识别的行，配置合法性由 Zod 校验；不要依赖解析器拒绝所有拼写错误           |
| FC               | 优先平台注入配置，无需上传真实 `.env`；Web Function 不依赖持久磁盘或常驻后台执行                         |
| 生产依赖         | 根 loader 使用根运行依赖 `dotenv`；镜像或裁剪产物必须保留 loader 所需依赖，启动前验证实际模块解析        |
| IP 缓存          | `ipaddr.js` 解析/分类，`lru-cache` 最多 1000 项、TTL 六小时；实例回收后缓存丢失不影响正确性              |

更新依赖前检查维护状态、安全公告、Node 22 与 Linux 兼容性、安装脚本和传递依赖。停止维护或存在未修复适用漏洞的依赖不得未经评估直接引入；维护活跃不代表已经通过安全审计。

队列配置与投递边界见本页「异步任务与部署组合」。FC HTTP 实例不能保证请求结束后的任务执行。上线前验证独立消费者、幂等/重试、Redis 持久化、连接上限、积压告警和停机恢复。仅存在队列包不代表部署已完成，也不会自动使现有审计可靠投递。

## 日志、安全与告警责任

- 操作审计主表与详情事务写入，正文读取有实际字节上限；删除主日志同步删除详情。日志按结构递归脱敏并限制深度与体积，不输出 Cookie、认证头、密码、令牌、Redis 连接凭证或原始驱动异常。
- 审计复用 requestId（详情的 traceId），写失败记录可检索事件；请求 ID 校验长度与字符，不能原样信任客户端输入。应用访问与异常日志使用稳定 event、requestId、业务码和 HTTP 状态，日志事件不翻译。
- 审计与地址补全是非持久的进程内任务。停机先停止接入并等待请求，再有界等待后台任务，最后关闭 Redis/DB；超时记录事件，进程异常退出仍可能丢失任务。

| 范围       | 部署方责任                                                                                                                              |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 操作审计   | 进程内 best-effort，可能丢失，且支持授权删除/清空；不具备必达、不可篡改或合规保证。合规需求需额外设计可靠投递、外部不可变留存与访问审计 |
| 应用日志   | 收集 stdout/stderr，保护脱敏后的日志，按 requestId 检索；设定容量、轮转、保留与删除权限。stdout 输出不代表已收集                        |
| 告警       | 覆盖不可用/就绪失败、5xx、依赖超时、审计写入失败、备份失败、容量与证书到期；明确值班人、通知渠道和处置步骤                              |
| 权限与数据 | RBAC 不提供租户、部门或记录归属隔离；新增业务在服务端检查访问范围                                                                       |
| 开放 API   | 静态 key allowlist 不提供租户身份、scope、配额或自动轮换；部署方管理发放、撤销与人工轮换，避免 key 进入前端构建或日志                   |

模板没有默认审计保留期，也没有按期限清理的维护命令。现有授权删除/清空接口用于人工管理；部署方按业务和法规制定期限、外部留存与定期清理方案。实施定期清理前明确授权、分批、dry-run 和恢复措施。

## 权限、会话与故障契约

- 内部业务路由集中声明 public / permission 策略；公共接口使用显式 allowlist，受保护接口要求会话与 API 授权，漏声明或通配业务路由不能靠中间件例外放行。开放平台 API Key 为空时拒绝所有鉴权请求。
- 非系统管理员不能重置、修改或删除系统管理员，单删与批删一致；不能修改内置角色的菜单或 API 授权。角色目标必须存在；用户角色替换先校验并去重，再同事务提交。菜单结构写入串行化校验，祖先/后代遍历遇环以业务错误结束。
- 删除角色只移除该角色及其关联，不给无角色用户隐式补授示例角色；默认角色由注册、创建或明确的迁移流程绑定。注册用户及默认角色绑定同事务提交，角色缺失或不可用时拒绝创建。
- 登录按账号与来源限制失败次数，多实例使用共享存储；Redis 不可用返回 503，真实限流才返回 429。IP 以直连 socket 或显式可信代理为准，客户端自报公网 IP 不能作为身份依据。
- 认证由 Better Auth 与 Redis 双校验。密码变更、签发和刷新不能用过期凭证重新激活会话；access 过期不等于整个会话结束，可撤销索引保留至 refresh 或实际会话结束。过期订阅与定时维护共同清理在线记录，不能只依赖不可重放的 Pub/Sub。
- 撤销须使 Redis 凭证及对应 Better Auth 会话均不可继续认证，不能只删展示记录。单次撤销失败返回失败并保留重试依据；批量仅删除实际处理的索引，不误删并发新会话，不承诺跨 MySQL/Redis 原子事务。refresh 为独立随机凭证，每次成功刷新原子轮换，同一旧 refresh 并发仅一次成功；access 不能用于刷新。旧版相同 access/refresh 不再允许刷新，更新后需重新登录。
- 新建和修改密码要求至少 6 字符且最多 72 UTF-8 字节，避免 bcrypt 截断。登录和校验旧密码保留完整输入；不自动重置或重哈希已有密码。
- Redis 并发建连共享一次有界尝试，主连接及过期订阅断线后可恢复；故障期间受保护请求拒绝放行。恢复后验证登录、刷新、撤销和在线维护，不能仅凭重新连接宣称会话恢复完成。

| 情况                        | HTTP / 业务码        | 客户端行为                           |
| --------------------------- | -------------------- | ------------------------------------ |
| 凭证缺失、过期、撤销        | 401 / `10002`        | 清理身份并进入登录页                 |
| 权限不足                    | 403 / `10005`        | 提示，保留身份                       |
| 参数错误                    | 400 / `10001`        | 提示，保留身份                       |
| 真实登录限流                | 429 / 共享限流码     | 提示稍后重试                         |
| Redis、DB、会话服务暂不可用 | 503 / 共享不可用码   | 拒绝当前请求，保留身份，允许之后重试 |
| 未预期异常                  | 500 / 共享内部错误码 | 安全提示，保留身份，不泄露内部详情   |

API 响应契约迁移为 `code`、`msg`、`data`、`requestId`，保留稳定 `messageKey`；有插值时提供安全 `msgParams`，无参数时省略。错误 `data` 为 `null`，字段校验可提供 `errors: [{ field, code, msg }]`，不含原始输入或内部异常。原 `message` / `params` 不再返回，前后端及外部消费者需要同步升级。404、413、超时与校验错误走相同契约。错误码以 `packages/shared/src/api/types.ts` 为准；业务码区分类别，显式 key 区分具体文案，不由中文文案反推。语言按 `Accept-Language` 协商，默认 Server 中文、OpenAPI 英文，未知 key 安全兜底。requestId 仍是请求关联标识，不冒充分布式 traceId；本轮不新增 ts。实施与验证状态见项目活动计划。

客户端刷新等待队列在任何失败路径均结束；503、网络故障和普通业务错误不清理身份。页面负责普通错误展示，HTTP 层仅对身份过期去重提醒；身份切换清理旧标签与过期路由初始化。令牌到期时间使用带时区 ISO 8601。写请求不自动重试；需要重试时明确幂等读或幂等键、次数及截止时间，刷新队列仅重发尚未提交的原请求配置。

## 发布门禁与人工配置

`pnpm boundaries:check` 检查维护源码中的 TS/JS/Vue 导入及 Web/shared 的依赖清单，不扫描 tests 和生成 d.ts；`pnpm api:check` 在临时目录离线生成、格式化两套契约，与当前文件逐字节比较后编译消费者，漂移时失败且不改文件。先用 `pnpm api:gen server --offline` 与 `pnpm api:gen openapi --offline` 更新并审查生成结果；合法的未提交生成更新可正常通过检查。`pnpm test:integration` 创建独占 Docker MySQL 8.0/Redis；`pnpm test:e2e` 通过隔离 runner 的 `--e2e` 启动 Server、OpenAPI、Web，执行后台 HTTP API、开放平台鉴权及浏览器登录与页面测试。E2E 需安装匹配版本的 Playwright Chromium，示例与扩展方式见 [测试指南](testing.md)。实际通过状态以对应提交的运行记录为准。

边界检查包括 `@/`、`@build/` 别名，以及 import type expression、import equals require。契约编译断言位于 `packages/api/src/contract-check.ts`：检查登录请求与 Web 共用的 shared Schema 输出兼容，并对登录/刷新响应与 `Required<_output>` 作双向兼容检查；不代表所有接口消费者均已覆盖。

CI 与 Release 已通过 `workflow_call` 复用 `.github/workflows/quality.yml`。质量任务依次运行 `api:check`、`check`、`test`、`build`、`test:integration`、Playwright Chromium 安装、`test:e2e`；Release 的发布任务通过 `needs: quality` 等待同一提交的质量任务成功，才运行 Changesets。

Changesets 显式启用私有包 `version` 与 `tag`；应用保持 `private: true`，发布命令只创建版本 tag，不发布 npm 包。根 `scripts/load-env.mjs` 及类型声明进入 Turbo 全局缓存输入，后端 build 无输出缓存，Web 仍缓存 dist。

同一工作流还独立构建 Server、OpenAPI、Web、Worker、All 生产镜像，检查 Linux 容器中的 workspace 安装和构建。镜像构建与质量检查全部成功才允许发布；镜像构建成功仍需部署环境的依赖连接与入口验收。

维护者必须在 GitHub 手工启用 main/dev 的 branch protection 或 ruleset，要求实际 workflow 对应的状态检查、评审与受控绕过权限，并限制直接推送；仓库 YAML 不会自动启用这些设置。首次启用及 workflow 改名后核对状态名称并测试失败确实阻止发布。配置存在、单次本地通过与 GitHub 已执行通过是三种不同证据。

分支、提交和发布流程见[协作与发布手册](project/git-workflow.md)。
