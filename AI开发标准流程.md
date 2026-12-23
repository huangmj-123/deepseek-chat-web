# AI 辅助软件开发标准流程（含 Skill 标注版）

> 适用于用 Claude Code / Cursor 等 AI 工具从 0 到 1 做项目。
> 每个阶段写清：目的、输入、步骤、**每步用到的 Skill**、MCP/工具、产物、验收标准、提示词模板。
> 原则：**每阶段有产物和验收门；先澄清再动手；文档放 `docs/`；一切进 git；小项目可裁剪。**
> 标注说明：`Skill: xxx` 表示本机已安装、该步骤优先加载的 skill；`[按技术栈选]` 表示按语言/框架选一个。

---

## 阶段 0：项目初始化（开工前必做）

**目的**：仓库、规范、工具链就位，让新会话能直接开工。

| 步骤 | 做什么 | Skill |
|---|---|---|
| 0.1 | 建仓库、`.gitignore`，建目录 `docs/`、`src/`、`tests/`、`plans/` | — |
| 0.2 | 生成项目级 `CLAUDE.md`（技术栈、目录约定、启动/测试/lint 命令、代码风格、禁改文件） | `Skill: init` |
| 0.3 | 规划目录结构与模块拆分 | `Skill: python-project-structure`（Python 项目） |
| 0.4 | 配置项目 `.mcp.json`：只开本项目需要的 MCP | `Skill: mcp-builder`（需要自写 MCP 时） |
| 0.5 | 确认语言版本、包管理器、测试框架、lint/formatter | `Skill: context7-mcp`（查框架当前版本与配置） |
| 0.6 | 如果马上要写功能：开隔离工作区 | `Skill: using-git-worktrees` |
| 0.7 | 排查已有 superpowers 流程问题 / 决定用哪些通用 skill | `Skill: using-superpowers` |

**产物**：仓库骨架、项目 `CLAUDE.md`、`.mcp.json`
**验收**：新会话只看仓库就能跑起项目、知道规范。

---

## 阶段 1：业务规划与立项

**目的**：值不值得做？ROI、资源是否匹配。

**输入**：一个想法、约束条件（预算、时间、人力、合规）。

| 步骤 | 做什么 | Skill |
|---|---|---|
| 1.1 | 聊天澄清目标、用户、痛点，先把真实意图聊清楚 | `Skill: brainstorming`；需求没头绪时用 `Skill: ask-before-answer`（每次只问一个问题） |
| 1.2 | 竞品/市场快速扫描 | （联网搜索 MCP / 对话模型） |
| 1.3 | 评估投入产出：人力、周期、成本、收益假设 | `Skill: brainstorming` |
| 1.4 | 划定一期范围（Must / Should / 暂不做），排里程碑 | — |
| 1.5 | 生成立项书和 Roadmap，人工确认 | `Skill: docx`（需要 Word 交付时） |

**MCP**：联网搜索 MCP（如有）；context7 不适用本阶段
**产物**：`docs/00-立项书.md`、`docs/01-Roadmap.md`
**验收**：一句话说清给谁解决什么问题；一期能独立交付；时间人力有粗略估算

**提示词模板**
```
我想做一个【产品/功能】，面向【用户】，解决【痛点】。
先用 brainstorming 的方式和我聊清楚目标用户、核心价值、竞品、风险、一期范围（多轮提问），
最后输出：立项书（Markdown）+ 按周排的 Roadmap。
```

---

## 阶段 2：需求分析

**目的**：确定用户是谁、业务目标、功能边界。

**输入**：立项书、Roadmap。

| 步骤 | 做什么 | Skill |
|---|---|---|
| 2.1 | 用户画像与 3-5 个核心场景 | `Skill: brainstorming` |
| 2.2 | 功能清单，逐条写验收标准（Given/When/Then 或检查项） | `Skill: api-design-principles`（涉及接口类需求时） |
| 2.3 | 优先级排序（MoSCoW），明确“一期不做什么” | `Skill: ask-before-answer`（范围有歧义时逐个确认） |
| 2.4 | 非功能需求：性能、安全、权限、兼容性、部署环境 | `Skill: auth-implementation-patterns`（涉及登录鉴权时）、`Skill: secrets-management`（涉及密钥/配置时需要列清） |
| 2.5 | 业务流程梳理（Mermaid 流程图） | — |
| 2.6 | 低保真原型 / 页面结构草图 | `Skill: frontend-design`（定页面气质和布局）；多组件页面可参考 `Skill: web-artifacts-builder` |
| 2.7 | 汇总 PRD，人工评审确认 | `Skill: docx` / `Skill: pdf`（对外交付文档时） |

**MCP/工具**：强推理模型深度调研、Figma Make / Pencil、Next AI Draw.io / Mermaid
**产物**：`docs/02-PRD.md`、`docs/03-业务流程图.md`、原型链接或 `docs/prototypes/`
**验收**：每个 Must 功能都有可验证的验收标准；明确列出范围外事项；流程图与功能清单一致

**提示词模板**
```
基于 docs/00-立项书.md 和 docs/01-Roadmap.md，写一期 PRD：
1) 用户画像与 3 个核心场景；2) 功能清单（含优先级 MoSCoW 和验收标准）；
3) 非功能需求；4) 业务流程图（Mermaid）；5) 一期范围外清单。
不确定的地方先用提问方式问我，不要自行假设。
```

---

## 阶段 3：系统设计

### 3.1 HLD 高层设计

| 步骤 | 做什么 | Skill |
|---|---|---|
| 3.1.1 | 架构风格（单体/前后端分离/微服务）及理由 | `Skill: brainstorming`（多方案权衡时） |
| 3.1.2 | 模块划分与依赖关系（Mermaid / Excalidraw 架构图） | `Skill: python-project-structure`（Python 项目分层与接口） |
| 3.1.3 | 技术选型表：候选、选择、理由、版本 | `Skill: context7-mcp`（核对当前版本/API）；`[按技术栈选]`：`java-spring-boot` / `fastapi-templates` / `nodejs-backend-patterns` / `typescript-advanced-types` / `async-python-patterns` / `python-type-safety` |
| 3.1.4 | 数据流：核心请求从入口到存储的链路 | — |
| 3.1.5 | 外部依赖：第三方服务、账号、费用、降级方案；密钥清单 | `Skill: secrets-management`（凭据管理方案） |
| 3.1.6 | 部署与运维：环境、CI/CD 草图、日志监控 | `Skill: deployment-pipeline-design`；容器化/K8s 时用 `Skill: k8s-manifest-generator` |

**产物**：`docs/04-HLD.md`
**验收**：每个功能模块能找到归属；选型有依据；外部依赖明确。

### 3.2 LLD 详细设计

| 步骤 | 做什么 | Skill |
|---|---|---|
| 3.2.1 | 数据模型：ER 图 + 数据字典（表、字段、类型、约束、索引） | `Skill: postgresql-table-design`（PostgreSQL）；需要迁移时用 `Skill: database-migration` |
| 3.2.2 | 查询设计与性能预估（复杂查询/索引方案） | `Skill: sql-optimization-patterns` |
| 3.2.3 | API 设计：先写 OpenAPI YAML，再导入 Apifox / Swagger UI 校验 | `Skill: openapi-spec-generation`；接口规范参考 `Skill: api-design-principles`；鉴权方案 `Skill: auth-implementation-patterns` |
| 3.2.4 | 关键流程时序图、错误码、状态机、权限规则 | `Skill: auth-implementation-patterns`（权限模型） |
| 3.2.5 | 目录结构与模块接口 | `Skill: python-project-structure`（Python 项目） |
| 3.2.6 | UI 高保真原型 | `Skill: frontend-design`；数据类界面用 `Skill: dataviz`（图表/仪表盘配色与规范）；独立 HTML 产物用 `Skill: web-artifacts-builder` |

**MCP/工具**：AI 生成 Mermaid/YAML、AIUML / Liam ERD、Apifox / Swagger、Figma、context7
**产物**：`docs/05-LLD.md`、`docs/api/openapi.yaml`、`docs/schema.sql` 或 ER 图、UI 原型链接
**验收**：任一 Must 需求都对应到“模块 + API + 数据表”；字段/类型/错误码一致；接口导入 Apifox 无报错。

**提示词模板**
```
基于 docs/02-PRD.md，输出：
1) HLD：架构图（Mermaid）、模块划分、技术选型表（含理由，版本先用 context7 核对）；
2) LLD：ER 图 + 数据字典、OpenAPI 3.0 YAML、核心时序图、错误码表。
只做一期 Must 功能；不确定处列问题清单。
```

---

## 阶段 4：开发实现

**核心思想**：澄清需求 → 计划模式出计划 → 分步实现 → 每步测试 → 审查。

**输入**：PRD、HLD/LLD、openapi.yaml、原型。

### 4.1 单个功能/任务循环

| 步骤 | 做什么 | Skill |
|---|---|---|
| 4.1.1 | **澄清**：让 AI 复述需求、列出歧义，用提问确认 | `Skill: ask-before-answer`；`Skill: brainstorming`（需求还模糊时） |
| 4.1.2 | **计划**：进计划模式，拆小任务（每步 ≤ 半天），列改动文件、测试点，存 `plans/<功能>.md` | `Skill: writing-plans` |
| 4.1.3 | 创建功能分支 / 隔离工作区 | `Skill: using-git-worktrees` |
| 4.1.4 | **TDD**：先写失败测试 → 最小实现 → 通过 → 重构 | `Skill: test-driven-development`；测试写法参考 `Skill: python-testing-patterns`（Python） |
| 4.1.5 | **执行计划**：按计划逐步实现，每步可验证 | `Skill: executing-plans`（自己执行）；`Skill: subagent-driven-development`（任务多时交给子代理逐个实现和审查）；`Skill: dispatching-parallel-agents`（2+ 个互不依赖任务并行） |
| 4.1.6 | 按任务类型加载的专项规范 | 后端：`[按技术栈选]` `fastapi-templates` / `nodejs-backend-patterns` / `java-spring-boot`；Python：`async-python-patterns`、`python-type-safety`；TS：`typescript-advanced-types`；前端：`frontend-design`（新界面视觉）、`dataviz`（图表） |
| 4.1.7 | **调试**：遇 bug 或测试失败先系统性找根因 | `Skill: systematic-debugging` |
| 4.1.8 | **审查**：完成后审查正确性、边界、安全、可读性 | `Skill: requesting-code-review`；处理意见时 `Skill: receiving-code-review`；内置 `code-review`（查 PR/分支）；`simplify`（复用/简化清理）；安全专项 `security-review` |
| 4.1.9 | **验证**：跑测试、lint、类型检查、构建，再下结论 | `Skill: verification-before-completion` |
| 4.1.10 | **同步文档**：接口/表变了改 LLD 和 openapi.yaml | `Skill: openapi-spec-generation`（接口变化时） |
| 4.1.11 | **收尾**：功能完成后决定合并/开 PR/清理分支 | `Skill: finishing-a-development-branch` |
| 4.1.12 | 长任务/后台任务让 AI 自己循环推进 | 内置 `loop`；运行项目看效果用内置 `run` |

### 4.2 MCP 加持（开发阶段常用）

| MCP | 用途 |
|---|---|
| context7 | 查第三方库最新 API/配置，不凭记忆写 |
| serena | 符号级搜索、引用分析、重命名 |
| pycharm | PyCharm 开着时的 IDE 能力（运行配置、lint、Notebook、重构） |
| Figma | 按 Figma 原型还原页面 |
| playwright | 浏览器自动化、页面调试、截图验证（配合 `Skill: webapp-testing`） |

**产物**：代码、单元测试、`plans/*.md`、更新后的设计文档
**验收**：测试全绿、lint/类型/构建通过、每个 PR 对应 PRD 验收标准、审查意见已处理、文档与代码一致

**提示词模板（单任务）**
```
实现【功能 X】（对应 PRD 第 X 节，接口见 openapi.yaml 的 /xxx）。
先不要写代码：
1) 复述你对需求的理解和边界，列出歧义/待确认问题；
2) 用 writing-plans 给出实现计划：改哪些文件、数据/接口变化、每个任务的测试点；
3) 我确认后按 TDD 一步步实现，每步跑测试，完成后做 code review 并汇报验证结果。
```

---

## 阶段 5：集成测试与验收

| 步骤 | 做什么 | Skill |
|---|---|---|
| 5.1 | **单元测试**（开发中持续） | `Skill: test-driven-development`、`Skill: python-testing-patterns` |
| 5.2 | **冒烟测试**（提测前）：核心主流程能启动、能走通 | `Skill: verification-before-completion` |
| 5.3 | **E2E 测试**：真实用户视角跑完整链路，Playwright 自动化 | `Skill: webapp-testing`（Playwright 测本地网页、点按钮、截图、看日志）；用 playwright MCP 交互 |
| 5.4 | **回归测试**：修 bug/发版后重跑已有用例 | `Skill: webapp-testing`；调用内置 `run` 启动应用复验 |
| 5.5 | **人工验收**：对照 PRD 验收标准逐条确认 | `Skill: verification-before-completion` |
| 5.6 | **安全复查**：上线前扫一遍 | 内置 `security-review`；密钥泄漏检查可用 `Skill: secrets-management` 的思路 |
| 5.7 | **Bug 流程**：复现 → 写失败测试 → 根因 → 修复 → 回归 | `Skill: systematic-debugging` → `Skill: test-driven-development` |
| 5.8 | 整理测试报告 | `Skill: docx` / `Skill: xlsx`（需要表格/Word 交付时） |

**产物**：`tests/e2e/` 自动化脚本、`docs/06-测试报告.md`、Bug 清单及状态
**验收**：冒烟、E2E 全通过；无阻塞级 bug；PRD 验收标准逐条打勾

---

## 阶段 6：发布与复盘（导图未列，建议补上）

| 步骤 | 做什么 | Skill |
|---|---|---|
| 6.1 | 发布检查单：配置、密钥、数据库迁移、回滚方案 | `Skill: secrets-management`；有迁移时 `Skill: database-migration` |
| 6.2 | 部署流水线 / 环境变量 / 灰度与回滚 | `Skill: deployment-pipeline-design`；容器/K8s 时 `Skill: k8s-manifest-generator` |
| 6.3 | 打 tag、写 CHANGELOG、观察日志监控 | — |
| 6.4 | 复盘并沉淀经验：把踩过的坑写进全局/项目 `CLAUDE.md`；想固化流程就写新 skill | `Skill: skill-creator` / `Skill: writing-skills` |

---

## 附：本机 Skill 速查（按用途归类）

| 用途 | Skill |
|---|---|
| 需求澄清/规划 | brainstorming、ask-before-answer、writing-plans、executing-plans、using-superpowers、diagnosing-superpowers |
| 并行与子代理 | dispatching-parallel-agents、subagent-driven-development |
| TDD 与调试 | test-driven-development、systematic-debugging、verification-before-completion、python-testing-patterns |
| 代码审查 | requesting-code-review、receiving-code-review（内置 code-review、simplify、security-review） |
| Git 工作流 | using-git-worktrees、finishing-a-development-branch |
| API / 架构 | api-design-principles、openapi-spec-generation、auth-implementation-patterns |
| 数据/数据库 | postgresql-table-design、database-migration、sql-optimization-patterns |
| 技术栈规范（[按技术栈选]） | python-project-structure、python-type-safety、async-python-patterns、fastapi-templates、nodejs-backend-patterns、typescript-advanced-types、java-spring-boot |
| 前端/视觉 | frontend-design、dataviz、web-artifacts-builder、canvas-design、webapp-testing |
| 运维/安全 | deployment-pipeline-design、k8s-manifest-generator、secrets-management |
| 文档产出 | docx、pdf、pptx、xlsx |
| 元技能 | context7-mcp、mcp-builder、skill-creator、writing-skills |
| 内置命令类 | init、run、loop、code-review、simplify、security-review、claude-api |

---

## 项目规模裁剪建议

| 规模 | 必做阶段 | 可合并/省略 |
|---|---|---|
| 个人小工具（1-3 天） | 0 初始化、2 简化需求、4 开发（含单测）、5 冒烟+E2E | 立项书、HLD 写进 README 几段话；LLD 只写数据表 |
| 中型项目（2-4 周） | 全流程，立项和需求各 1 页 | 原型可低保真；测试以单测 + E2E 主链路为主 |
| 团队项目 | 全流程 + 评审门禁 | 每阶段产物需人工评审签字，文档进版本库 |

---

## 阶段门禁速查（每个阶段问自己）

- [ ] 阶段 1：值不值得做？范围清楚吗？
- [ ] 阶段 2：验收标准写了吗？不做什么写了吗？
- [ ] 阶段 3：每个需求都有模块 + API + 表吗？版本核对过吗？
- [ ] 阶段 4：先写测试了吗？跑过 lint/测试/构建吗？Review 了吗？
- [ ] 阶段 5：主链路 E2E 过了吗？老功能回归了吗？
- [ ] 阶段 6：能回滚吗？文档更新了吗？
