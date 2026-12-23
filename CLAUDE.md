# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 仓库现状

这是课程作业项目：带登录注册的 DeepSeek 聊天页面，前端 React、后端 FastAPI、数据库 MySQL，使用 Docker Compose 部署。设计与计划已经批准：

- `docs/规格设计.md` — 规格设计文件，需求、接口、数据模型、Git 流程、容器化的唯一依据。
- `plans/开发计划.md` — 22 个任务的实现计划，每个任务一个 feature 分支，含验收标准、测试方式、截图节点。
- `AI开发标准流程.md` — 课程给定的标准流程文档，**不修改**。

构建、测试、lint、E2E、Compose 的命令在对应任务（T3–T5、T18、T20）完成后写入本文件，目前尚不可用。

## Git 纪律（强制）

- `main` 只接收来自 `dev` 的 Pull Request。唯一例外是 T1 的初始提交。此后**禁止**对 `main` 修改、提交、推送；本地 `main` 只允许 `git merge --ff-only origin/main` 同步。
- 每个任务从 `dev` 新建 `feature/t<编号>-<英文短名>`，在其上有提交，完成后 `git checkout dev && git merge --no-ff <分支>`，然后推送该 feature 分支到远程，**不删除**。
- 提交信息用中文，格式 `feat(auth): 实现注册与登录`，类型取 `feat / fix / test / docs / chore / build`。
- 每次提交或推送后，向 `deliverables/开发过程记录.md` 追加一行。
- 禁止提交 `.env`、API key、密码、JWT 密钥；仓库只提交 `.env.example`。
- 本仓库的提交身份为 `huangmengjia <370107730+huangmj-123@users.noreply.github.com>`（仓库级配置，不修改全局配置）。
- 访问 GitHub 的命令（`gh`、`git push/fetch`）必须走本机系统代理，否则 DNS 解析到不可达地址而失败；代理地址从注册表读取，不写入仓库、不打印。

## 验收纪律

- 任何“完成”的结论都要有实际运行过的命令输出作为证据，不得凭代码看起来正确下结论。
- 深度思考与联网搜索已用真实 DeepSeek API 验证通过（2026-12-23）。`.env` 中 `DEEPSEEK_BASE_URL` 留空时后端会退回内置模拟服务，此时交付物必须如实标注为模拟数据。

## 来自 `AI开发标准流程.md` 的约定

- **原则**：每个阶段都有产物和验收门；先澄清再动手；文档放 `docs/`，计划放 `plans/`，代码放 `src/`，测试放 `tests/`（E2E 放 `tests/e2e/`）；一切进 git；小项目可按文档末尾的裁剪建议省略阶段。
- **阶段产物路径**：`docs/00-立项书.md`、`docs/01-Roadmap.md`、`docs/02-PRD.md`、`docs/03-业务流程图.md`、`docs/04-HLD.md`、`docs/05-LLD.md`、`docs/api/openapi.yaml`、`docs/06-测试报告.md`，实现计划在 `plans/<功能>.md`。
- **单个功能开发循环（阶段 4.1）**：澄清需求并列出歧义 → 先写实现计划、经确认再动手 → 功能分支或隔离工作区 → TDD（失败测试 → 最小实现 → 通过 → 重构）→ 遇 bug 先找根因 → 完成后 code review → 跑测试 / lint / 类型检查 / 构建后再下结论 → 接口或表变更时同步 LLD 和 openapi.yaml。
- **实现功能前的提示词约定**：在用户确认需求理解和实现计划之前不写代码，不自行假设有歧义的需求。
- **收尾**：功能完成后再决定合并 / 开 PR / 清理分支；发布前要有回滚方案。

## 语言

用户使用中文交流，回复、文档和提交说明默认用中文。
