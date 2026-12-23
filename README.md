# DeepSeek 聊天页面

课程作业项目：带登录注册的 DeepSeek 聊天网页。前端 React、后端 FastAPI、数据库 MySQL，配 Docker Compose 编排。开发过程严格按 GitFlow 进行，远程 `main` 受保护且只能通过 Pull Request 变更。

- 远程仓库：<https://github.com/huangmj-123/deepseek-chat-web>（公开）
- 规格设计：`docs/规格设计.md`　开发计划：`plans/开发计划.md`（均已批准）
- GitFlow 与分支保护的实际配置：`docs/GitFlow与分支保护说明.md`
- 开发过程与已知限制：`deliverables/开发过程记录.md`　截图说明：`deliverables/截图指引.md`

## 已实现的功能

| 功能 | 状态 |
|---|---|
| 注册、登录、退出，未登录不能访问聊天接口 | ✅ 已实现并实测 |
| SSE 流式输出与 Markdown 渲染（标题、列表、表格、代码块高亮） | ✅ 已实现并实测 |
| 深度思考：可开关，流式展示思考过程，可折叠 | ✅ 已实现并实测（模拟数据） |
| 联网搜索：可开关，展示搜索步骤与来源列表 | ✅ 已实现并实测（模拟数据） |
| 会话管理：列表、新建、切换、重命名、删除，标题自动生成 | ✅ 已实现并实测 |
| 模型切换：DeepSeek-V4.1-Flash 与 DeepSeek-V4-Pro | ✅ 已实现并实测 |
| GitFlow 分支模型与 main 分支保护 | ✅ 已配置并实测 |
| Docker 容器化（Dockerfile、Compose 三个容器） | ⚠️ 文件已生成，**未构建、未启动验证** |

## 立即体验（本机开发，不需要 Docker）

需要两个终端。数据库默认用 SQLite，便于在没装 MySQL 的机器上跑起来。

```bash
# 终端 1：后端
cd backend
python -m venv .venv
.venv/Scripts/python -m pip install -r requirements.txt      # Windows；Linux/macOS 用 .venv/bin/python
export DATABASE_URL="sqlite:///./dev.db"                      # Windows PowerShell 用 $env:DATABASE_URL="sqlite:///./dev.db"
export JWT_SECRET="随便一串足够长的随机字符串"
.venv/Scripts/python -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# 终端 2：前端
cd frontend
npm install
npm run dev
```

浏览器打开 <http://127.0.0.1:5173/>，注册一个账号即可使用。后端接口文档在 <http://127.0.0.1:8000/docs>。

用 MySQL 时，把 `DATABASE_URL` 改成 MySQL 连接串即可，例如
`mysql+pymysql://deepseek:口令@127.0.0.1:3306/deepseek_chat?charset=utf8mb4`。

## 用 Docker Compose 启动（三个容器）

```bash
cp .env.example .env      # 填写数据库口令与 JWT_SECRET
docker compose up -d --build
docker compose ps         # 应看到 mysql、backend、frontend 三个服务
```

然后打开 <http://127.0.0.1:8080>。**注意：本项目的容器化文件已生成，但开发期间未执行镜像构建与启动验证。**

## 切换到真实 DeepSeek API

默认不配置 key 时，后端启用内置的模拟 DeepSeek 服务。要接真实官方 API，在 `.env` 中设置：

```bash
DEEPSEEK_API_KEY=你的 key
DEEPSEEK_BASE_URL=https://api.deepseek.com
```

后端代码对模拟与真实 API 完全同一套，不需要改代码。

## 验证情况（如实说明）

- 后端接口用真实运行的服务逐项实测 19 个场景，全部符合预期：注册（201）、重名（409）、登录、错误密码（401）、带与不带 token 的 `/auth/me`、模型列表、会话新建/列表/重命名/删除、越权与非法 id 均返回 404、空标题返回 422、流式 Markdown、深度思考、联网搜索步骤与来源、模型切换、标题自动生成、历史持久化、上游故障返回 502、非法模型返回 422。
- 前端用真实浏览器驱动验证，`node tools/verify-app.mjs` 的 13 项检查全部通过，页面无未捕获异常，控制台无报错。
- 未编写单元测试套件与全量 E2E 回归；未做界面美化与响应式适配。

## 已知限制

1. **真实 DeepSeek API 未联调**：没有 API key，功能全部用内置的模拟 DeepSeek 服务验证。它按官方接口格式返回，界面与交互真实可用，但内容不是真实模型生成，也不访问真实互联网。
2. **Docker 未完整构建**：Dockerfile 与 Compose 文件已生成，但未执行 `docker build`，也未启动前端、后端、MySQL 三个容器，容器化部署尚未验证。开发期数据库用的是 SQLite。
3. **深度思考与联网搜索为模拟数据**：来源链接指向 example.com / example.org 示例网址。
4. **未做完整自动化测试与界面美化**。

## 目录结构

```
.
├─ backend/               FastAPI 后端（app/、Dockerfile、requirements.txt）
├─ frontend/              React 前端（src/、Dockerfile、nginx.conf）
├─ docs/                  规格设计、GitFlow 与分支保护说明
├─ plans/                 开发计划
├─ tools/                 verify-app.mjs：浏览器交互验证与截图脚本
├─ deliverables/          开发过程记录、截图指引、screenshots/、logs/
├─ compose.yaml           前端 + 后端 + MySQL 三个容器
└─ .env.example           环境变量样例（.env 不入库）
```

## 分支与提交约定

`main` 只接收来自 `dev` 的 Pull Request，任何人不得直接提交或推送；每个任务从 `dev` 新建 `feature/*` 分支，完成后用 `--no-ff` 合并回 `dev` 并保留该分支。详见 `docs/GitFlow与分支保护说明.md`。
