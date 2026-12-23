# DeepSeek 聊天页面

课程作业项目：一个带登录注册的 DeepSeek 聊天网页，使用 React + FastAPI + MySQL 实现，并用 Docker Compose 部署。

## 功能

- 用户注册、登录、退出，未登录不能访问聊天功能
- SSE 流式输出与 Markdown 实时渲染（含代码块高亮、表格、列表）
- 深度思考：可开关，流式展示思考过程
- 联网搜索：可开关，展示搜索步骤与来源引用
- 会话管理：新建、列表、切换、重命名、删除，标题自动生成
- 模型切换：在 DeepSeek 可用模型之间切换

## 文档

| 文档 | 内容 |
|---|---|
| `docs/规格设计.md` | 规格设计文件（需求、架构、接口、数据模型、Git 流程、容器化） |
| `plans/开发计划.md` | 开发计划（22 个任务、分支规划、验收标准、截图节点） |
| `docs/GitFlow与分支保护说明.md` | 分支模型与 main 的保护规则（T2 生成） |
| `docs/部署说明.md` | Docker Compose 启动与切换到真实 DeepSeek API（T18 生成） |
| `docs/真实API验证清单.md` | 拿到 API key 后的逐项验证表（T20 生成） |
| `deliverables/开发过程记录.md` | 每个任务的执行记录 |
| `deliverables/截图指引.md` | 每张作业截图对应的步骤与复现方法 |

## 目录结构

```
.
├─ docs/            规格与设计文档
├─ plans/           开发计划
├─ backend/         FastAPI 后端（T3 起）
├─ frontend/        React 前端（T4 起）
├─ tests/e2e/       Playwright E2E 测试（T5 起）
├─ tools/           截图与过程记录脚本（T5 起）
└─ deliverables/     过程记录、截图指引、截图与日志
```

启动、测试与部署的命令将在对应任务完成后补充到本文件。
