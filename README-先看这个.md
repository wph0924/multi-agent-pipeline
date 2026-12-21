# 多 Agent 软件开发流水线 · 最终版 v2

目标：把软件开发流程整合成多 Agent 流水线，人只把关两头（确认需求、批准上线），中间拆任务、写代码、测试、评审、部署由 Agent 分工完成。

适用范围：个人项目到企业级项目；任意语言/框架（流程层不绑定技术栈，只需替换 CI 命令和目录约定）。

## 组合定版（按你现有工具）

| 环节 | 工具 | 职责 |
|---|---|---|
| 调度者 | Antigravity | 拆任务、派活、跟踪、汇总汇报，不写业务代码 |
| 架构师 / 评审 / 复杂开发 | Claude Code | 定接口与架构、评审 PR、处理跨模块难题 |
| 并行工人 | Codex（需补装；没装前用 Antigravity 子 Agent 顶替） | 在隔离分支异步完成单个任务并提 PR |
| 共享状态 | GitHub 仓库 | 任务单、接口文档、代码、PR 全部在这里，Agent 不靠聊天传话 |
| CI/CD | GitHub Actions | 自动测试、构建；批准后自动部署 |
| 部署（个人版） | 你的 Altare 免费服务器 | 先跑通个人版；企业版换 K8s，见 enterprise/ |

## 第一次搭建（照顺序做，约 30–60 分钟）

### 第 0 步：准备
- GitHub 账号；本机装好 Antigravity、Claude Code；（可选）Codex。
- 想好第一个项目一句话需求。没想好就用 examples/短视频制作台试跑/ 里的现成试跑任务。

### 第 1 步：建仓库
1. GitHub 新建仓库（个人项目建议 Private），不要勾选自动生成 README。
2. 把本包全部文件复制到仓库根目录（AGENTS.md 必须在根目录）。注意 `.github/` 是隐藏文件夹，复制时别漏了它，CI 和 PR 模板都在里面。
3. 提交并推送到 main。这一次是唯一允许直接推 main 的提交。

### 第 2 步：保护 main 分支
仓库 Settings → Branches → Add branch protection rule，分支名填 `main`，勾选：
- Require a pull request before merging
- Require status checks to pass before merging（选 CI 的 check；第一次跑完 CI 后才会出现）
- Require conversation resolution before merging
- Do not allow bypassing the above settings（企业版再开，个人版可选）

### 第 3 步：选技术栈 CI
从 ci-examples/ 里选与你项目一致的一份（node / python / java / go / dotnet），
把内容复制替换.github/workflows/ci.yml，并把里面的构建/测试命令改成你项目的真实命令。
其他语言照同样结构写：检出代码 → 装运行时 → 装依赖 → lint → 测试 → 构建。

### 第 4 步：填项目信息
打开 AGENTS.md，把四处填好。
这份文件是所有 Agent 的总规则，每个 Agent 开工前必须先读它。

### 第 5 步：密钥进 Secrets
仓库 Settings → Secrets and variables → Actions，添加部署需要的密钥（如服务器 SSH 信息）。
铁律：密码、Token、API Key 只进 Secrets（企业版进 Vault），永远不写进代码、任务单或聊天记录。

### 第 6 步：接调度者
用 Antigravity 打开这个仓库，把 prompts/启动提示词-复制即用.md 里的「调度者启动词」发给它，
并把你的需求一句话给它。它应先产出：任务拆分清单 + 每张任务单（放 tasks/），而不是直接写代码。

### 第 7 步：架构先行
把「架构师启动词」给 Claude Code，让它先填 docs/architecture.md 和 docs/api.md。
接口没定死之前，前后端不许开工——这是并行不打架的前提。

### 第 8 步：并行开发
调度者把任务单分别派给前端/后端工人（Codex 或 Antigravity 子 Agent）。
每个工人：读 AGENTS.md → 读自己的任务单 → 在独立分支开发 → 自测 → 提 PR。
分支命名：`feat/TASK-编号-简述`、`fix/TASK-编号-简述`。

### 第 9 步：评审与合并（你第一次出场）
CI 自动跑测试；评审 Agent（Claude Code，提示词见 roles/评审.md）查 PR 并留言。
CI 绿 + 评审通过后，你点 Merge。你不看代码细节，只看：任务单验收标准是否逐条达成。

### 第 10 步：部署与回归（你第二次出场）
合并到 main 后，部署工作流先等你批准（GitHub Environment 审批），批准后自动部署。
测试 Agent 按任务单的验收标准做回归，调度者给你一份汇总报告：做了什么、测了什么、有什么风险。

## 一次需求的完整流转

你给一句话需求 → 调度拆任务单 → 架构定接口 → 前后端并行分支开发 → 各自提 PR
→ Actions 自动测试 → 评审 Agent 查 PR → 你批准合并 → Actions 部署（你批准）
→ 测试回归 → 调度汇总报告。

## 衔接靠什么（核心）

Agent 之间不靠自由聊天，靠三样结构化文件传话，格式都已在本包定死：
1. tasks/ 任务单：做什么、验收标准、允许改哪些目录。
2. docs/api.md：前后端接口约定，先定死再并行。
3. PR：交付物 + 自测证据 + 评审意见，全部留痕。

## 常见坑

- 一上来派五六个 Agent：先 2 个工人 + 1 个评审跑通一个小项目，再加角色。
- 任务单写得含糊：验收标准必须可逐条勾选，否则评审无从判断。
- 工人越界改文件：AGENTS.md 已锁目录权限，评审发现越界直接打回。
- CI 命令是占位就合并：CI 必须真跑测试，红了不许合并，没有例外。
- 密钥写进代码：一旦提交进 Git 历史等于泄露，必须立刻轮换。

## 企业级怎么升级

流程和分工不用推倒重来，在外面加三层：安全（SSO/审计/Vault）、质量（代码扫描/镜像仓库）、
规模（K8s/多仓库/任务系统对接）。清单见 enterprise/企业级升级清单.md。
