# 搭建与上线清单（逐项打勾）

## 搭建（第一次）
- [ ] GitHub 建仓库，本包文件放根目录并推送
- [ ] main 分支保护：必须 PR、必须 CI 通过、必须解决评审留言
- [ ] ci-examples/ 选技术栈替换 .github/workflows/ci.yml，命令改成真实命令
- [ ] AGENTS.md 四处项目信息填好（项目名/技术栈/目录/部署目标）
- [ ] 部署密钥进 Settings → Secrets and variables → Actions
- [ ] production 环境设人工批准（Settings → Environments）
- [ ] Antigravity 打开仓库，发调度者启动词
- [ ] Claude Code 打开仓库，发架构师启动词
- [ ] （可选）补装 Codex 当并行工人；没装先用 Antigravity 子 Agent

## 每次需求
- [ ] 你给一句话需求，调度者拆任务单，你确认拆分
- [ ] 架构师定/改接口文档
- [ ] 工人并行分支开发，各自提 PR 附自测证据
- [ ] CI 全绿 + 评审通过，你批准合并
- [ ] 部署经你批准，测试回归，调度者汇总报告

## 红线（任何时候）
- [ ] CI 红不合并；评审没过不合并；不绕过分支保护
- [ ] 密钥不进代码/文档/聊天；发现泄露立刻轮换
- [ ] 工人不越界改目录；需求不清先确认再开工
