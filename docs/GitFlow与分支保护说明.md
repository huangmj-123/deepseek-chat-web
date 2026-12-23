# GitFlow 与分支保护说明

本文件说明本项目采用的分支模型、合并方式、GitHub 上对 `main` 的保护规则，以及验证保护确实生效的方法。文中记录的是**实际配置结果**，不是计划值。

远程仓库：<https://github.com/huangmj-123/deepseek-chat-web>（公开，默认分支 `main`）

## 1. 分支模型

| 分支 | 作用 | 谁可以改动 |
|---|---|---|
| `main` | 稳定分支，作业提交时展示的最终代码 | **只能通过 Pull Request 从 `dev` 合并**。任何人不得直接提交、修改或推送 |
| `dev` | 集成分支 | 由各 feature 分支合并而来 |
| `feature/t<编号>-<英文短名>` | 单个任务的开发分支 | 从 `dev` 创建，在其上有提交 |

`main` 上有且仅有一次直接提交：仓库初始化时的 `chore: 初始化仓库与项目文档`。这次提交发生在启用保护规则之前，作用是让仓库存在并放入已批准的规格设计文档与开发计划。此后 `main` 的每一次变化都来自 `dev` 的 Pull Request。

## 2. 单个任务的流程

```bash
git checkout dev
git checkout -b feature/t03-backend-init     # 从 dev 建 feature 分支
# ... 开发、验证、提交 ...
git checkout dev
git merge --no-ff feature/t03-backend-init   # 保留合并节点，Git Graph 中可见分支结构
git push origin dev
git push origin feature/t03-backend-init     # feature 分支推送到远程并保留，不删除
```

- 合并使用 `--no-ff`，因此每次合并都会产生一个 merge commit，`git log --graph` 与 VS Code 的 Git Graph 能看出 feature → dev → main 的结构。
- feature 分支合并后**保留**并推送到远程（GitFlow 惯例是合并后删除，本项目为课程截图需要而保留，这是有意的偏差）。
- 提交信息用中文，格式 `类型(范围): 描述`，类型取 `feat / fix / test / docs / chore / build`。
- 每次提交或推送后，在 `deliverables/开发过程记录.md` 追加一行。

## 3. 集成到 main 的流程（Pull Request）

每个里程碑结束时：

```bash
git push origin dev
gh pr create --base main --head dev --title "M1：仓库与前后端工程初始化" --body "..."
# 在 GitHub 上查看 PR（此时可截图），然后合并
gh pr merge --merge
git checkout main && git merge --ff-only origin/main && git checkout dev   # 本地只做快进同步
```

- PR 一律以 **merge commit** 合并，不使用 squash 与 rebase，以保留分支与合并结构。
- 本地 `main` 只做 `git merge --ff-only origin/main`，不在本地产生新提交，也不做普通合并或变基。

## 4. GitHub 上对 main 的保护规则（实际配置）

在 **Settings → Rules → Rulesets** 中为 `main` 创建了一个 branch ruleset：

| 项 | 值 |
|---|---|
| 名称 | `main 保护：禁止删除与强推，必须通过 PR 合并` |
| Ruleset ID | `30284910` |
| 目标分支 | `~DEFAULT_BRANCH`（即 `main`） |
| Enforcement | `active` |
| 规则 1 | `deletion` — 限制删除，禁止删除 `main` |
| 规则 2 | `non_fast_forward` — 阻止强制推送，禁止改写 `main` 的历史 |
| 规则 3 | `pull_request` — 合并前必须先创建 Pull Request（要求审批人数为 0，本人无法批准自己的 PR） |
| 绕过名单 `bypass_actors` | 空 — **对仓库管理员同样生效**，账号主人也不能直接推送 |

配置命令：

```bash
gh api --method POST repos/huangmj-123/deepseek-chat-web/rulesets --input ruleset.json
```

配置结果（实际返回）：

```json
{"id":30284910,"target":"branch","enforcement":"active",
 "rules":["deletion","non_fast_forward","pull_request"],
 "conditions":["~DEFAULT_BRANCH"],"bypass_actors":[]}
```

### 为什么没有启用 “Restrict updates（限制更新）”

GitHub 的 ruleset 中另有一条 `update` 规则。若启用它且不允许任何人绕过，那么**通过 PR 合并到 main 也会被拒绝**，PR 将永远无法合并。因此本项目用 `pull_request` 规则实现“main 不允许直接推送”：直接推送被拒绝，而 PR 合并可以正常进行。这一点已用下面的实测验证。

## 5. 验证保护确实生效（实测记录）

在临时分支上造一个提交，尝试直接推送到 `main`：

```
$ git push origin HEAD:main
remote: error: GH013: Repository rule violations found for refs/heads/main.
remote: Review all repository rules at https://github.com/huangmj-123/deepseek-chat-web/rules?ref=refs%2Fheads%2Fmain
remote:
remote: - Changes must be made through a pull request.
remote:
 ! [remote rejected] HEAD -> main (push declined due to repository rule violations)
error: failed to push some refs to 'https://github.com/huangmj-123/deepseek-chat-web.git'
exit code: 1
```

结论：**直接推送 `main` 被远程拒绝**，错误码 `GH013`，退出码 1。完整输出保存在 `deliverables/logs/main-push-rejected.txt`。验证用的临时分支与提交随后删除，未进入任何长期分支。

同理可验证禁止删除：在仓库的 Branches 页面尝试删除 `main` 会被同一规则拒绝。

## 6. 提交身份与网络

- 本仓库内的提交身份为 `huangmengjia <370107730+huangmj-123@users.noreply.github.com>`，是仓库级配置（`git config --local`），公开仓库中不会出现私人邮箱。
- 本机访问 GitHub 必须走系统代理，否则 DNS 会把 `github.com` 解析到不可达地址而超时。代理只在仓库级 `git config --local http.proxy / https.proxy` 中设置，不修改全局配置。
- `.env`、API key、数据库口令、JWT 密钥都在 `.gitignore` 中，仓库只提交 `.env.example`。
