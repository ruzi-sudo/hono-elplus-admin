## 变更摘要

<!-- 简述本次 PR 解决的问题或新增的能力 -->

## 关联 SDD 文档

- 需求与设计：项目 Skill `records/<feature>-design.md`，或已归入的长期手册（无则填 N/A）
- AI 实施计划：项目 Skill `records/<feature>-implementation-plan.md`（纯文档或局部修复可填 N/A）

## 变更类型

- [ ] `feat` 新功能
- [ ] `fix` Bug 修复
- [ ] `refactor` 重构
- [ ] `docs` 文档
- [ ] `chore` / `ci` 工程与配置

## 提交前自检

- [ ] 已运行 `pnpm check`（oxlint + oxfmt + typecheck）
- [ ] 已运行 `pnpm test` 且全部通过
- [ ] 已运行 `pnpm build` 且全部应用构建/类型检查通过
- [ ] 如涉及接口变更，已同步 `packages/api`（`pnpm api:gen`）
- [ ] 如涉及表结构变更，已更新 `packages/db` 与 Drizzle 迁移
- [ ] 如涉及对外版本变更，已执行 `pnpm changeset`
