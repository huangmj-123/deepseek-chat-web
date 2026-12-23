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
| 深度思考：可开关，流式展示思考过程，可折叠 | ✅ 已实现并实测（**真实 DeepSeek API**） |
| 联网搜索：可开关，展示搜索步骤与来源列表 | ✅ 已实现并实测（**真实 DeepSeek API**，28 个搜索结果、7 条真实来源） |
| 会话管理：列表、新建、切换、重命名、删除，标题自动生成 | ✅ 已实现并实测 |
| 模型切换：DeepSeek-V4.1-Flash 与 DeepSeek-V4-Pro | ✅ 已实现并实测（真实 API 下两个模型均能回复） |
| GitFlow 分支模型与 main 分支保护 | ✅ 已配置并实测 |
| Docker 容器化（Dockerfile、Compose 三个容器） | ✅ 已构建并启动，三个容器全部 healthy，`http://localhost:8080` 冒烟测试 9 项通过；已切换**真实 DeepSeek API**（`mode: deepseek`） |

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

然后打开 <http://127.0.0.1:8080>。

**已实际验证的结果（2026-12-23）**：

- `docker compose config` 校验通过（退出码 0）
- 三个容器全部构建并启动成功，均 `(healthy)`、重启次数 0：`dsc-mysql`（mysql:8.4，3306/tcp）、`dsc-backend`（8000/tcp）、`dsc-frontend`（0.0.0.0:8080->80/tcp）
- `http://localhost:8080` 冒烟测试 `node tools/smoke-docker.mjs` **9 项全部通过**：页面打开、容器内注册登录、经 nginx 反代访问 `/api/health`（`database: up`、`mode: mock`）、流式 Markdown 渲染、深度思考与联网搜索与模型切换、刷新后历史仍持久化到 MySQL 容器、控制台无报错、无 4xx/5xx 请求

构建过程中做过两处适配：给 Docker Desktop 配置了可用的镜像加速器 `https://docker.m.daocloud.io`（原配置中的 `docker.mirrors.ustc.edu.cn` 域名已失效）；在 `backend/Dockerfile` 中为 pip 指定清华 PyPI 镜像源并加重试（容器内直连 pypi.org 会出现 SSL 握手超时，导致 sqlalchemy 报 `Could not find a version`）。历次失败报错保留在 `deliverables/logs/docker-build-errors.txt` 与 `deliverables/logs/docker-up-final.txt`。

## 切换到真实 DeepSeek API

默认不配置 key 时，后端启用内置的模拟 DeepSeek 服务。要接真实官方 API，在 `.env` 中设置：

```bash
DEEPSEEK_API_KEY=你的 key
DEEPSEEK_BASE_URL=https://api.deepseek.com
```

后端代码对模拟与真实 API 完全同一套，不需要改代码。

## 验证情况（如实说明）

三套浏览器验证脚本共 **31 项检查全部通过**，页面无未捕获异常，控制台无报错：

- `node tools/verify-all.mjs`（20 项）：登录页、注册进入聊天界面、会话新建/列表/重命名/切换/删除、模型下拉含两个模型且可切换、开关状态确实提交到聊天请求体、深度思考面板展示与展开收起、联网搜索步骤与来源引用、模型切换生效、Markdown 渲染（标题/列表/表格/代码块/行内代码）、刷新后保持登录、多轮历史消息顺序不颠倒、控制台无报错、无未捕获异常。
- `node tools/verify-title.mjs`（7 项）：首条消息后标题由「新对话」变为后端生成的标题、刷新后标题仍保持、重新打开会话标题与历史都在、空标题事件不覆盖默认标题。
- `node tools/verify-title-merge.mjs`（4 项）：手动重命名的标题覆盖本地标题、重命名后新消息不覆盖手动标题、刷新后加载的是后端已保存标题。

后端接口另用 curl 逐项实测：注册 201、重名 409、错误密码 401、越权与非法 id 均 404、删除 204、空标题 422、非法模型 422、上游故障 502；SSE 事件序列为 `meta → delta → title → done`；同一秒创建的消息顺序正确，三轮共 6 条严格交替、`seq` 递增不颠倒。

## 真实 DeepSeek API 验证结果（2026-12-23）

已填入真实 API key 并切换 `DEEPSEEK_BASE_URL=https://api.deepseek.com`，容器内 `/api/health` 返回 `mode: deepseek`。逐项实测：

- **真实流式输出**：22 个 delta 块，`usage` 含 `prompt_tokens_details`、`reasoning_tokens`、`safety_tokens`、`prompt_cache_hit_tokens` 等真实 API 专有字段
- **真实深度思考**：`reasoning_content` 返回真实思考内容（flash 与 v4-pro 均有）
- **真实联网搜索**：`deepseek_web_search` 两步完成，`kind=deep_search`、`status=completed`，第一步 28 个搜索结果，`annotations` 返回 7 条真实来源，含 `https://api-docs.deepseek.com/zh-cn/api/list-models/`、`https://www.ifanr.com/1701279` 等真实外部网址
- **真实自动标题**：返回 `DeepSeek API支持模型`
- **两个模型均能真实回复**：deepseek-flash 与 deepseek-v4-pro 均返回 HTTP 200 与真实内容

## 已知限制

1. **官方 API 限制：`deepseek-v4-pro` 不支持联网搜索与自动标题**。调用时官方返回 HTTP 400：`The server-side tool calls (deepseek_web_search, deepseek_read_url) and the title generation feature are unavailable for model deepseek-v4-pro. Please use deepseek-flash instead.` 即模型切换本身正常（v4-pro 能真实回复与深度思考），但「v4-pro + 联网搜索」「v4-pro + 自动标题」组合不可用，官方要求改用 deepseek-flash。本项目代码未做规避，遇到该组合时后端返回 502 并给出可读提示。
2. **模拟服务仍保留为默认后备**：`.env` 中 `DEEPSEEK_BASE_URL` 留空时，后端自动启用内置模拟 DeepSeek 服务（按官方格式返回，内容非真实生成）。当前已配置为真实 API。
3. **容器化部署已验证**：`docker compose up -d --build` 成功，三容器全部 healthy，`http://localhost:8080` 冒烟测试 9 项通过，并已切换真实 DeepSeek API。
4. **未做完整自动化测试与界面美化**：未编写单元测试套件与全量 E2E 回归，功能正确性以对运行中的服务逐项实测为准；界面为原生 CSS 的简洁实现。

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
