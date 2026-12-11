---
name: project-conventions
description: hono-elplus-admin 项目特有约束。修改 apps/*、packages/*、scripts/* 或项目规范时使用；API、安全、数据库与初始化细则按任务读取 references/backend.md。
---

# 项目约束

## 按需加载

| 任务 | 读取 | 职责 |
| --- | --- | --- |
| 定位包、命令、规范 | 根 `AGENTS.md` | 入口与不可越界的依赖关系 |
| 新功能安全设计、上线安全评审 | [模板安全基线](../../../docs/security-baseline.md) | 跨层威胁、输入/资源边界与部署验收；专项规则仍以本 Skill 对应 reference 为准 |
| 新功能、较大重构 | [references/sdd-workflow.md](references/sdd-workflow.md)、[references/design-spec.md](references/design-spec.md) | 流程、双文档与确认门禁 |
| AI 规则覆盖、后台任务盘点、待验收项 | [records/ai-review.md](records/ai-review.md) | 当前缺口与证据入口，不累积历史会话或充当完整验收证明 |
| 编写功能设计与实施计划 | `assets/templates/` | 双文档暂存本 Skill `records/`；完成后有效内容归入长期手册，阶段记录按授权清理 |
| API、认证、审计、DB、初始化、后台任务 | 本 Skill 的 `references/backend.md` | 项目长期业务与信任边界 |
| Vue 页面、组件、路由、状态、HTTP、前端验证 | 本 Skill 的 `references/frontend.md` + Vue 专项 Skill | 管理端职责与交互边界 |
| API 契约生成、开放平台、共享类型与工具函数 | 本 Skill 的 `references/contracts-shared.md` | 跨包契约、服务隔离与工具归属 |
| Git、提交、发布 | [人工协作与发布手册](../../../docs/project/git-workflow.md)、[references/git-workflow.md](references/git-workflow.md) | docs 维护共同操作流程；Skill 维护 AI 授权与执行约束 |
| Vue、Hono、认证库等具体 API | 对应专项 Skill | 框架用法；不覆盖项目规则 |

读取任务相关的完整小节及其必要上下文；不要默认遍历所有 Skill、references 或历史功能文档。节省重复加载，不削减必要约束。

文档按读者与职责区分：项目流程、协作与版本发布等非业务人工文档统一放 `docs/project/`；面向人的开发协作、版本发布、业务契约、使用教程、配置与运维手册放 `docs/`；面向 AI 的执行规则、实施计划、执行记录与模板放本 Skill。共同操作流程以 `docs/` 为唯一来源，AI 按需引用；不把人工手册藏进 Skill，也不在两处复制维护。根 README、AGENTS 等保留各自入口职责。

## 代码组织

| 内容 | 位置与约束 |
| --- | --- |
| 后端功能 | Server 沿用 `routes/<domain>/` 的 routes / schemas / handlers，在 `app.route.ts` 挂载；OpenAPI 当前由 `app.ts` 装配，业务增长时按职责拆分，不为形式复制入口；业务规则留在负责模块 |
| 前端 | 页面与私有组件放 `apps/web/src/views/<domain>/`；通用组件放 `components/`，接口放 `api/<domain>/` |
| DB | Schema 唯一来源 `packages/db/src/schema/`；迁移 `apps/server/drizzle/`；基线 `docker/mysql/init.sql` |
| 测试 | 各包独立 `tests/`，按业务域镜像源码；跨端 E2E 放根 `tests/e2e/`；不混入 `src/` / `dist/` |
| 文档、脚本 | 人类文档与长期契约 `docs/`；AI 规则在本 Skill `references/`，活动任务双文档 `records/`，模板 `assets/templates/`；工程脚本根 `scripts/`，使用 TS |

- TS、脚本用 `kebab-case`；Vue 用 `PascalCase.vue` 或 `index.vue`。仅大小写改名也用 `git mv`。
- 根级 `oxlint` / `oxfmt` 是唯一格式与 lint 工具；沿用仓库包管理器，不引入 ESLint / Prettier。
- 导出函数、中间件、工具和共享类型写 TSDoc；内部注释解释规则与取舍。OpenAPI 字段通过 Schema 描述。
- 优先 Node 22 原生能力；新日期逻辑使用 `date-fns`，不新增 `dayjs` 耦合。
- 不需要原地修改时优先 `.toSorted()` / `.toReversed()`，避免修改共享数组。沿用 `.gitattributes`、UTF-8 无 BOM 和已有格式，不批量改行尾；脚本使用 `node:path` 处理文件路径。
- 新环境变量只更新实际消费者的 `.env.example`、环境 Schema 和必要的脚本/Compose 传递配置；核对 Server、OpenAPI、Web 与 Docker 的归属，不按固定数量复制。服务端秘密不进入 Web。分组中文注释注明用途、默认值及生产限制，只放占位值。

### 命名、目录与注释示例

| 类别 | 约定与示例 | 禁止 / 注意 |
| --- | --- | --- |
| TS、工具、中间件、脚本 | `request-context.ts`、`seed-admin.ts` | 不在根目录散落 `.sh` / `.ps1` / `.bat`；受平台限制的脚本另行说明 |
| Hono feature | `user.routes.ts`、`user.schemas.ts`、`user.handlers.ts` | routes 定义 `createRoute`，schemas 定义 Zod，handlers 导出挂载校验钩子的 `OpenAPIHono`；`app.route.ts` 统一零前缀挂载 |
| Vue | `ApiCatalogDialog.vue` 或 `<domain>/index.vue` | 业务私有组件不塞进全局 `components/` |
| 测试 | `<target>.test.ts`，如 `list-sort.test.ts` | 与被测文件同名，在包的 `tests/` 按业务域归位，不编译到 `dist/` |
| 功能文档 | `<feature>-design.md` / `<feature>-implementation-plan.md` | 活动任务暂存本 Skill `records/`，完成后收敛到长期手册；不在源码或根目录堆临时文档 |
| SQL | Drizzle 生成 `0000_desc.sql` | Schema、迁移、初始化基线各归其位，不在 `src/`、`docs/` 或根目录散落 SQL |
| Docker | Compose、`<service>.Dockerfile`、环境模板与 Web Nginx 配置保留 `docker/`；MySQL 资源归入 `mysql/` | 构建上下文保持仓库根 |
| 大小写改名 | `git mv OldName.ts old-name.ts` | 保证 Windows 与大小写敏感平台一致 |

- 不把业务堆在 `src/` 根目录或单个巨型文件；按现有业务域与负责层修改，不为形式统一新增空层。
- Shared 的根 `src/index.ts` 只组合导出；多业务域校验、环境 Schema、协议与日志等独立职责进入所属目录，禁止叠加到根级万能文件。不以行数为唯一拆分依据，也不为单一紧密职责强制建目录。
- Shared 按 `api/`、`logging/`、`errors/`、`validation/`、`env/` 组织；校验按业务域拆分，环境 Schema 按服务/依赖消费者拆分。内部依赖具体模块，避免经总入口形成环。
- 拆分以独立职责、消费者和变更原因作为依据，不按函数数、行数或推测性扩展拆文件。紧密协作且共同变化的短函数留同一模块；只有一个实现文件时允许直接用目录 `index.ts` 承载实现，避免空转发层。交付前反查是否有可合并的小文件；不能用减少文件数重新混合无关职责。
- 共享 TypeScript 配置放 `packages/typescript-config/`，消费者声明 `workspace:*` 开发依赖并通过包名继承。配置包必须被 workspace 直接匹配；配置变动必须进入使用方的 Turbo 缓存输入。
- TypeScript preset 按实际运行环境选择：服务端和 DB 使用 `node.json`，Vue 使用 `vue.json`，跨端包使用 base 并显式声明所需 Web 标准库。base 不注入 DOM；不把 Node preset 等同于 NodeNext 模块迁移。
- 跨端共享代码不得直接读取 Node `process`、文件系统或浏览器 `window`、`document`、存储；环境值和 IO 由所属应用边界提供。Web 标准类型（如 URL、流）不代表可依赖 DOM；Shared 声明 DOM 库仅为现有跨端 Web API 类型，不授权使用浏览器专属 API。
- Windows/macOS/Linux 共用配置与工程脚本；不按操作系统复制 tsconfig。路径使用 `node:path`、`fileURLToPath`，命令使用 pnpm 脚本或跨平台 TS；不在共享命令中依赖 Bash/PowerShell 专有语法。路径和 import 大小写一致，大小写改名用 `git mv`；编码与换行遵循 `.gitattributes`。必须使用平台专有能力时明确适用范围和替代路径，不把单平台验证报告成跨平台通过。
- 仓库级 pnpm、Turbo、oxlint、oxfmt、commitlint 保留根配置入口；应用私有 Vite、PostCSS、Stylelint、Drizzle 配置留所属应用。`build/` 表示构建实现，运行时 Schema 不放工程配置包。
- 新增配置先判定所有者与消费者；出现至少两个实际消费者且规则一致时再抽共享。按工具职责命名配置包，不创建含义不明的 `packages/config`、`common` 大杂烩，不预建无消费者的 preset。
- TSDoc 适用于全部导出函数、中间件、工具与共享类型；内部注释解释 **Why**，不复述 **What**。Zod/OpenAPI 字段使用 `.openapi({ description })`；不保留大段注释掉的废弃实现。
- Node 原生能力示例：`process.loadEnvFile()`、`crypto.randomUUID()`、`fetch`、`fs.rmSync()`；先核对运行时版本和现有封装，不重复引入 polyfill。`fs.rmSync()` 的可用性不构成删除授权。

## 第三方依赖准入

- 优先选择持续维护、适配当前运行时的稳定库；不能仅凭知名度、下载量或“已有成熟库”引入依赖。
- 新增、替换或升级依赖前，查阅官方仓库与包注册信息，核对最近发布与提交、维护者对 issue/安全问题的响应、归档或弃用声明、安全公告及传递依赖风险。记录核查日期、来源、选用版本与结论；无法核实时明确标记未验证，不宣称安全。
- 已归档、明确停止维护、弃用无接替方案，或已知适用漏洞长期未修复的库默认禁止新增。长期无维护活动或无人响应的问题视为风险信号，优先选择活跃替代品；确需例外必须先说明风险、替代方案和退出计划并获得用户确认。
- 不用固定发版间隔代替维护判断：稳定小库发布少不等于停止维护，频繁发布也不等于安全；结合安全修复响应、运行时兼容和维护证据综合判断。
- 核对 Node.js 22、ESM、TypeScript、Windows/Linux 与实际阿里云 Serverless 部署形态；检查原生扩展、安装脚本、持久文件、常驻进程和连接要求。不能把本地 Node 更高版本通过当作 Node 22 或 FC 兼容证明。
- 选择适配项目的最新稳定版本，不使用预发布版或未经核查的旧版本；沿用仓库依赖管理和锁文件策略。依赖应由实际模块所有者声明，运行时依赖不得仅放 devDependencies；验证生产裁剪和容器中的模块解析。
- 无合适维护库时，先考虑原生能力；简单业务逻辑可局部自实现并补测试。密码学、认证协议和安全解析不因库停止维护就改为未经审查的手写实现。

## 实施与清理边界

- 实施前追踪行为、调用关系与不变量；明确假设、取舍、范围和可验证目标。有实质歧义先澄清，不靠猜测扩展需求。
- 优先复用负责该行为的现有层、原生能力与已安装依赖；只实现已确认需求，不增加推测性抽象、配置和扩展点。
- 精准修改需求相关代码；不顺带重构正常代码，不覆盖已有未提交工作。清理本次造成的无用导入、变量和注释掉的废弃代码；原有无关死代码先报告。
- 契约调整同步调用方、生成类型和测试；评估实际消费者、既有数据与部署影响。模板定位与兼容策略见根 [README.md](../../../README.md)。
- 删除前确认实际调用、脚本、容器、测试与文档引用；名称含 `legacy` 不代表无用。共享实现或必要的数据映射保留在所属层。
- 删除用户数据、改写已应用迁移或覆盖他人未提交改动不属于普通清理；破坏性数据操作需明确授权与恢复方案。
- 不提前引入 worker、队列、抽象接口或配置开关。可靠异步需求出现后，先明确投递、幂等、重试、失败处理与停机边界，再设计实施。
- “当前无消费者”用于判断实现与抽象，不作为删除文档或 Skill 的充分理由。保留后续能力的信任边界、触发条件与验证要求；明确其未实现状态，不预建能力。模板默认业务和部署策略允许集成方显式选择，不能把维护者个例写成通用不变量。

### 编码前与交付前自检

- 存在多种影响结果的解读时列出取舍；有更简单的实现应说明，不把未确认假设埋进代码。
- 一次性逻辑不提前抽象；当前结构确实阻碍职责归属时，按需求做必要重构，不为减少 diff 把规则放错层。
- 每行修改能够追溯至需求；发现无关旧代码问题先报告，不借本次整理擅自删除。
- 成功标准写成可验证行为：增加校验先验证非法输入，修复缺陷先复现，重构检查前后行为。多步骤计划逐项列实施内容与验证点，不以「能跑」代替验收。
- 读取阶段就脱敏；不把真实环境、凭证、连接串、原始敏感日志写进文档、工具输出或外部服务。

## 验证

- 文档改动：检查链接、命令和格式；无需为纯文档运行全量构建。
- 代码改动：先跑能证明行为与边界的测试和相关静态检查；交付代码前执行 `pnpm check`、`pnpm test`、`pnpm build`。不得把跳过或未执行报告为通过。
- 修复缺陷先补能复现的回归测试，新增校验覆盖非法输入；重构验证行为不变。共享规则覆盖纯工具与实际服务端/客户端边界，加入默认测试门禁；不能仅靠源码字符串匹配证明行为。
- 规范优先落入 lint、类型、Schema、测试与 CI；文档保留机检无法表达的业务理由和操作边界。交付报告区分通过、未验证与已知缺口。
- 发布、推送与 Changeset 的适用范围只在 Git 流程维护。
