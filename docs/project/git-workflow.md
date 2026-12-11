# Git 协作与发布全流程规范

本手册面向开发者与维护者，说明分支协作、版本管理和发布操作。AI 执行时同样遵守本手册；AI 专属授权与执行约束见项目 Skill 的 `references/git-workflow.md`。

## 1. 分支与环境映射

| 分支      | 位置                 | 对应环境                     | 规则                                                        |
| :-------- | :------------------- | :--------------------------- | :---------------------------------------------------------- |
| `main`    | 本地 + `origin/main` | 生产环境（Production）       | 仅接受验证后的 `dev` 合并，触发 Changesets 发布与 Changelog |
| `dev`     | 本地 + `origin/dev`  | 开发/联调环境（Development） | 日常集成分支，推送触发 CI 全量校验                          |
| `local/*` | **仅本地**           | 本地开发                     | 所有功能开发与修复在此进行，**严禁直接推送远端**            |

## 2. 标准开发与冲突处理流程

```mermaid
flowchart TD
  A["基于 dev 切出 local/feat-xxx"] --> B["按 SDD 完成文档与开发"]
  B --> C["本地通过 pnpm check + test + build"]
  C --> D["合并到本地 dev（有冲突先切分叉分支解决，分叉分支不推远端不主动删）"]
  D --> E["推送 origin/dev 触发 CI"]
  E --> F["验证通过后合并 main 并推送 origin/main"]
```

## 3. Commit 信息规范（Conventional Commits，已由 Commitlint 机检拦截）

格式：`<type>(<scope>): <subject>`（默认推荐中文，动词开头、简明扼要，末尾不加句号）

| `type`         | 适用场景                    | 示例                                       |
| :------------- | :-------------------------- | :----------------------------------------- |
| `feat`         | 新功能                      | `feat(openapi): 新增第三方订单查询接口`    |
| `fix`          | Bug 修复                    | `fix(server): 修复角色权限缓存未失效问题`  |
| `docs`         | 仅文档变更                  | `docs(sdd): 补充用户导出设计文档`          |
| `refactor`     | 重构（无新功能无修 Bug）    | `refactor(db): 抽离角色权限批量查询逻辑`   |
| `perf`         | 性能优化                    | `perf(web): 优化大表格虚拟滚动渲染`        |
| `test`         | 补充或修复测试              | `test(openapi): 补充 API Key 鉴权边界用例` |
| `style`        | 格式/样式调整（不影响逻辑） | `style(web): 统一表格操作列按钮间距`       |
| `build` / `ci` | 构建系统或 CI 流水线        | `ci(github): 新增 PR 语义标题检查`         |
| `chore`        | 依赖升级、脚本、配置维护    | `chore(deps): 升级 typescript 至 7.0.2`    |
| `revert`       | 回滚某次提交                | `revert: 回滚 feat(openapi) 订单接口`      |

- **常用 `scope`**：`web`、`server`、`openapi`、`db`、`shared`、`api`、`scripts`、`docker`、`deps`、`docs`、`ci`、`release`。
- **禁止写法**：`update`、`fix bug`、`123`、一次提交混杂多个无关功能。
- **破坏性变更**：在 `type(scope)` 后加 `!` 并在正文写 `BREAKING CHANGE: ...`。

## 4. Code Review 与发版流程

1. **提 PR**：按 `.github/PULL_REQUEST_TEMPLATE.md` 填齐 SDD 文档链接与自检项，PR 标题须通过 `pr-check.yml` 校验。
2. **Review 关注点**：包边界、N+1 与索引、数据恢复方案、当前调用方与契约同步、边界测试；按已确认的消费者与部署范围审查兼容性及 DDL 发布顺序。一次性兼容例外以功能设计为准，已应用迁移和现有数据受保护。
3. **版本发布**：功能合入前执行 `pnpm changeset` 记录变更类型（`patch`/`minor`/`major`）→ 合入 `main` 后由 `release.yml` 自动生成 Release PR、更新版本号与 `CHANGELOG.md`。

- 未明确授权不执行 commit / push / 发布；交付时提供建议提交信息。文档、测试或内部维护无对外版本变化时不强制 Changeset。

## 5. 工作区、提交与推送注意点

- 开始修改先看当前分支及工作区，开发在本地 `local/*` 分支；已有未提交修改视为用户工作，不能为制造干净状态 reset、checkout 覆盖、批量删除或自动 stash。
- 分支切换会受未提交工作影响时先保留现场；不主动提交用户工作、不擅自创建涵盖无关改动的 commit。必要时用独立 worktree 隔离，明确工作目录。
- 提交前逐项审查文件与 diff，按功能拆分，先给用户提交信息决定是否 commit；遵守 `.gitignore`，不强制加入真实配置、密钥或生成产物，不用 `git add .` 误收无关工作。
- 合并冲突先保留本地分叉分支，在分叉中解决并重新验证；不直接选 ours/theirs 丢掉另一侧逻辑。分叉分支不推远端、不主动删除。
- 验证通过后按授权合入本地 `dev`，再推送 `origin/dev`；只有发布流程明确授权才操作 main。`local/*` 和分叉分支不推送；不要使用源为 local 分支、目标为 dev 的 refspec 绕过本地集成。
- 当前 `scripts/git-guard.ts` 只检查远端目标是否为 main/dev，不能证明源分支、合并过程、用户授权或测试已合规；hook 是辅助检查，不能替代上述流程。不得用 `--no-verify` 绕过门禁。
- push 前对最终集成结果完成 `pnpm check`、`pnpm test`、`pnpm build`；本地功能分支通过不能代替冲突解决后结果通过。无新改动时不因形式重复执行相同检查。
- 不默认 force push、删除远端分支、改写已共享历史或发布 tag；遇到需要此类操作时明确范围并获得授权。
- Changeset 描述对外可见行为与破坏性影响，不把每次内部文档整理都当成版本发布。`release.yml` 配置不等于已实际发布，报告需区分配置、运行与发布结果。
- 发布前对同一提交完成包边界、两套契约检查、独占 MySQL/Redis 集成与浏览器冒烟门禁；Release 复用 CI 的质量 workflow，并依赖其成功。维护者需在 GitHub 手工启用 main/dev branch protection 或 ruleset、必需状态检查和评审，限制绕过；YAML 不会自动配置分支保护。实际检查名与操作责任见 `docs/operations.md`。

## 6. 现有自动化的实际覆盖

| 配置                                      | 当前执行                                                                                                                                      | 不代表                                                       |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `.github/workflows/ci.yml`、`quality.yml` | main/dev 的 push 和 PR 通过 workflow_call 复用质量任务；依次执行 api:check、check（含包边界）、test、build、integration、Playwright 安装、e2e | 配置不证明已执行通过；浏览器冒烟不代表全部 UI 或生产依赖验收 |
| 根 package.json 的 Git hooks              | pre-commit lint-staged、commit-msg commitlint、pre-push git-guard                                                                             | 不会自动替代完整测试与构建，也不证明源分支和授权正确         |
| `.github/workflows/release.yml`           | main push 后复用 quality.yml，发布任务通过 needs: quality 等待成功，再运行 Changesets 版本 PR 与 tag 流程                                     | 不证明当前已成功发布；不授权 agent 自动推送 main             |

以实际配置与对应实施记录区分已配置、待验证和执行通过；不凭上表认定 GitHub 分支保护或发布已经生效。

## 7. Changesets 协作操作

| 阶段     | 负责人              | 操作与检查                                                                                                                                   |
| -------- | ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 功能开发 | 开发者              | 对外行为变化时运行 `pnpm changeset`，选择实际受影响的包、版本级别，写用户可读的说明；将生成的 `.changeset/*.md` 与功能一起评审               |
| 集成评审 | 评审者              | 检查遗漏的调用方、破坏性影响、迁移步骤；Commit 类型不自动决定版本号                                                                          |
| 发布准备 | 维护者              | 确认 dev 最终集成结果通过质量门禁，经授权合入 main；不手动修改版本来替代 Changesets                                                          |
| 版本 PR  | Changesets / 维护者 | main 的 Release 工作流创建或更新版本 PR；审查包版本、内部依赖、Changelog 和消耗的 changeset，确认后合并                                      |
| 创建 Tag | Release 工作流      | 版本 PR 合入 main 后再次通过质量门禁，执行 `pnpm release`（构建与 `changeset tag`）；核对 Actions 日志和远端 Tag，不把版本 PR 合并当成已发布 |
| 回流 dev | 维护者              | 经授权把 main 的版本提交合回本地 dev，解决冲突并验证后推送 origin/dev，避免下一轮重复发版或版本倒退                                          |

### 版本级别与说明

- `patch`：兼容性修复；`minor`：兼容性新增；`major`：破坏性契约、配置或使用方式变化。
- 当前 Changesets 配置未启用 fixed/linked 分组，各包不保证统一版本；以版本 PR 实际结果为准。
- 当前允许私有包更新版本和创建 Tag，不代表发布到 npm。`pnpm release` 不执行 `changeset publish`。
- Changeset 示例说明：修复角色权限修改后缓存未及时失效；如有升级操作，明确迁移前提与人工步骤，不写密钥或内部环境地址。
- 纯文档、测试或不影响使用者的内部维护可不添加 Changeset；PR 中说明原因。不为凑版本生成空变更。
- 不在日常功能开发中随意执行 `pnpm changeset version` 或 `pnpm release`；前者修改版本与 Changelog，后者创建本地 Tag，均属于发布操作。

### 发布失败与恢复

| 情况             | 处理                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------- |
| 质量门禁失败     | 修复失败项，重新验证同一最终提交；不绕过检查发布                                                   |
| 未生成版本 PR    | 检查是否有待发布 changeset、Actions 权限，以及仓库是否允许 Actions 创建 PR；不要因此开放无关写权限 |
| Tag 阶段失败     | 先核对本地/远端已有 Tag 与日志，再决定重跑；禁止直接覆盖或删除已共享 Tag                           |
| 已发布版本有问题 | 优先修复后发新版本；部署回退与源码版本回滚分开处理，不改写已发布历史                               |

## 8. 可选云发布边界（待实现）

- 阿里云发布与部署默认关闭；未开启时跳过，不影响现有质量检查与 Changesets。
- 镜像发布、生产部署分别显式开启；已开启但必要配置缺失时失败，仅报告缺少的配置名，不输出原值。
- 仅可信分支/发布提交可使用云凭证；PR 不登录镜像仓库、不连接生产服务器。
- 拟采用 ACR 存储镜像、ECS Docker Compose 部署；生产手动触发或经 Environment 审批。配置契约与实施范围先评审，再修改工作流。
- 镜像、版本 Tag、部署使用的提交应可追溯；回退指定旧镜像，不自动回滚数据库迁移，不删除数据卷。
- 本节是已确认的安全边界和拟定部署方案，不表示目前已有云发布或部署能力。
