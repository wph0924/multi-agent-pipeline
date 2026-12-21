# TASK-005：部署到 Altare 与 CI 完善

- 负责角色：DevOps（Claude Code / 子 Agent）
- 依赖：TASK-002、TASK-003（建议同时等 TASK-004 测试就绪后再最终验证整条 CI/CD 流水线）
- 状态：待派发

## 背景
复刻并细化 `examples/短视频制作台试跑/试跑说明-第一批任务单.md` 中的 TASK-005。当前 `.github/workflows/deploy.yml` 仅包含 `TODO` 占位命令，`.github/workflows/ci.yml` 只执行 `npm test`（尚未明确检查构建/语法或连接真实测试）。`AGENTS.md` 指定的部署目标为「Altare 免费服务器（新加坡）」。

## 目标
完善 `.github/workflows/ci.yml` 与 `.github/workflows/deploy.yml`（及必要的 SSH + systemd 部署脚本），实现合并 `main` 后经 GitHub Environment（`production`）人工批准，安全部署「短视频制作台」到 Altare SSH Linux VPS（Node.js + systemd），且部署失败能保留上一版本不带病上线。

## 验收标准（可逐条勾选，评审照此核对）
- [ ] `.github/workflows/ci.yml` 在 PR 和 `push main` 时真实执行与 `AGENTS.md` 一致的检查命令（含 `npm test` 及基础语法/lint 检查，无硬编码假绿）
- [ ] `.github/workflows/deploy.yml` 保留 `environment: production` 人工审批门槛，禁止未经人工批准自动直推生产
- [ ] 所有敏感配置（`SERVER_HOST`、`SERVER_USER`、`SSH_PRIVATE_KEY` 等）仅通过 GitHub Secrets 注入，仓库代码、工作流、脚本、PR 描述中均无明文密钥或私钥
- [ ] 提供基于 **SSH + Node.js + systemd** 的部署脚本与 systemd unit 模板（如 `deploy/` 下），支持幂等发布（如版本目录/软链切换）、`systemctl restart` 重启及健康检查（访问服务首页或 `/api/v1/*` 探活）
- [ ] 部署过程保护本地 JSON 文件持久化目录（数据目录置于发布版本目录之外），不因重新部署清空已有看板项目数据
- [ ] 部署失败或健康检查失败时，自动回滚/保留上一版本并使工作流变红上报，不带病上线
- [ ] 附部署说明（需在 GitHub Secrets / Environments 提前配置的变量清单与回滚操作步骤）
- [ ] 工作流通过校验，CI 全绿（实际生产触发须等用户配置 Secrets 并人工批准）

## 允许修改的目录
- `.github/`
- 部署脚本目录（如 `deploy/` 或 `scripts/`，需在 PR 中保持最小范围且不碰业务代码）

## 依赖的接口
- 依赖 TASK-001 确定的服务启动方式、端口变量（`PORT`）、持久化目录变量（`DATA_DIR`/`DB_PATH`）及健康检查接口（若有）
- 依赖 TASK-002 的 `npm start` 与 TASK-003 的 `frontend/` 文件结构
- 若依赖 TASK-004 接入 `npm test`，须在确认 `package.json` 归属后对齐

## 不做什么（范围外）
- 不修改 `backend/`、`frontend/`、`tests/`、`docs/` 的业务逻辑或接口
- 不在仓库内写入任何真实服务器 IP、账号密码、SSH 私钥或 Token
- 不绕过分支保护、CI 检查或 `production` 人工审批
- 不自行修改 `AGENTS.md` 或企业级/云平台无关配置

## 待确认
- **已拍板（2026-12-20）**：
  - Altare 服务器形态：标准 SSH Linux VPS，使用 Node.js + systemd 部署
  - 持久化保护对象：本地 JSON 文件（部署时需与代码发布目录隔离）
- **仍待确认**：
  - 域名与 HTTPS：部署后是通过 IP:端口访问，还是已有域名与反向代理（如 Nginx/Caddy）？
  - Secrets 清单确认：仓库 Settings → Secrets 中需配置的项（如 `SERVER_HOST`、`SERVER_PORT`、`SERVER_USER`、`SSH_PRIVATE_KEY`、`DEPLOY_PATH`、`DATA_DIR`、`APP_PORT` 等）及服务器 Node.js 版本（建议 22）
  - CI 语法检查方式：原生无框架项目是否仅用 `node --check` 校验 JS 语法 + `npm test`，暂不引入 ESLint 依赖（推荐）？
