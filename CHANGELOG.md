# Changelog

本项目遵循 [Semantic Versioning](https://semver.org/) 与 [Conventional Commits](https://www.conventionalcommits.org/)，版本变更由 Changesets 自动维护。

## [Unreleased]

### Added

- 引入 Oxlint + Oxfmt 替代 ESLint + Prettier
- 引入 `.editorconfig`、`.gitattributes`、`.vscode` 统一编辑与跨平台换行规范
- 新增 `packages/shared` 与 `packages/api` 共享包及项目级 `AGENTS.md`
- 新增 `scripts/` TypeScript 跨平台工程脚本（`docker.ts`、`clean.ts`、`check-env.ts`）
- 引入双文档规范与 Git 分支规范（现位于 `.agents/skills/project-conventions/references/` 下的 `design-spec.md` 与 `git-workflow.md`）
- 引入 Changesets、Commitlint 与 GitHub Actions CI/CD 流水线
