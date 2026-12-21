# TASK-002：后端项目接口与服务入口

- 负责角色：后端工人（Codex / 子 Agent）
- 依赖：TASK-001（必须等 `docs/architecture.md` 与 `docs/api.md` 定稿并经确认后再开工）
- 状态：待派发

## 背景
复刻并扩展 `examples/短视频制作台试跑/试跑说明-第一批任务单.md` 中的 TASK-002。按 `AGENTS.md` 约定，后端使用原生 Node.js HTTP 服务（无框架起步），需要实现短视频制作台的全部 REST API、数据持久化、入参校验、错误处理以及静态资源托管，并按 `AGENTS.md` 备注在 `package.json` 补充 `start` 脚本使 `npm start` 生效。

## 目标
严格依据定稿后的 `docs/architecture.md` 与 `docs/api.md`，在 `backend/` 下实现完整的后端 HTTP 服务与持久化层，并在 `package.json` 仅补充 `start` 脚本，确保本地与 Altare 服务器可通过 `npm start` 直接启动并访问前后端。

## 验收标准（可逐条勾选，评审照此核对）
- [ ] `npm start` 可正常启动后端服务，监听端口从环境变量 `PORT` 读取（带合理默认值，见 `docs/architecture.md`），不硬编码密钥或敏感配置
- [ ] 严格按 `docs/api.md` 实现全部接口（列表、新增、更新阶段/进度/标题/备注、删除——以定稿文档为准），响应字段名、类型、状态码、时间格式（ISO 8601 UTC）与文档完全一致
- [ ] 完整实现入参校验：标题必填（及长度限制）、阶段必须是五列合法枚举之一、进度必须为 `0–100` 整数、非法 JSON 或不存在的 ID 返回规定状态码与统一错误结构 `{ "error": { "code": "...", "message": "..." } }`
- [ ] 本地 JSON 文件持久化生效：新增项目、修改阶段、修改进度、编辑标题/备注、删除项目后，重启服务数据不丢失
- [ ] JSON 文件存储具备读写保护与原子写入（如先写临时文件再 rename），启动时自动建目录/空数组文件，并发写入不损坏数据；通过环境变量（按 `docs/architecture.md` 约定）指定数据路径，不污染仓库 git 状态
- [ ] 按 `docs/architecture.md` 约定托管 `frontend/` 静态文件（含防路径穿越校验），访问 `/` 可返回前端入口页面且不影响 `/api/v1/*` 路由
- [ ] 日志不输出敏感信息；未捕获异常返回统一 500 错误格式，不泄露堆栈到响应体
- [ ] PR 中附完整自测证据（启动命令、各接口 curl/脚本验证结果、错误入参验证结果、重启持久化验证结果）
- [ ] `package.json` 仅改动 `scripts.start`（未擅自新增第三方依赖或修改 `scripts.test`）
- [ ] 相关自动化测试通过，CI 全绿

## 允许修改的目录
- `backend/`
- `package.json`（**已获用户授权**：仅限补充 `scripts.start`；如需新增任何依赖或改动其他字段，须先停下向调度者申请）

## 依赖的接口
- 依赖 TASK-001 定稿的 `docs/api.md` 中全部 `/api/v1/*` 接口定义
- 依赖 TASK-001 定稿的 `docs/architecture.md` 中数据模型、持久化方案、端口及静态资源托管约定

## 不做什么（范围外）
- 不修改 `frontend/`、`docs/`、`tests/`、`.github/`
- 不引入 Express/Fastify/Koa 等 Web 框架（遵守 `AGENTS.md`「无框架起步」）
- 不自行发明 `docs/api.md` 未定义的字段、路由或错误码；如发现文档缺漏，停下走接口变更流程
- 不实现登录鉴权、外部 AI API 调用或视频文件上传/转码

## 待确认
- **已拍板（2026-12-20）**：
  - 持久化方案：本地 JSON 文件
  - 进度校验：`0–100` 整数百分比
  - 功能范围：包含删除项目、编辑标题和备注
  - `package.json` 授权：允许仅修改 `scripts.start`
- **仍待确认**：
  - 数据文件默认存放路径以 TASK-001 `docs/architecture.md` 定稿为准（注意：禁止后端私自修改 `.gitignore`，如需忽略默认数据文件请向调度者申请）
