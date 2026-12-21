# 架构说明

> 本文档为「短视频制作台」v1 架构定稿（TASK-001），与 [api.md](./api.md) 共同作为前后端、测试与 DevOps 的唯一技术基准。修改架构边界、数据模型或运行契约前，须先更新本文档并经架构师与调度者确认。

## 系统概览

- **项目名称**：短视频制作台
- **目标用户与核心场景**：面向个人创作者或小型内容团队，在一个轻量的五列看板上管理短视频项目从选题到可发布的全流程，支持新增项目、拖拽或点击切换阶段、维护制作进度（`0–100` 整数百分比）、编辑标题和备注、删除项目（二次确认），并可在桌面端与手机端浏览器中使用。
- **系统边界**：
  - **做什么（v1 范围内）**：
    - 五列固定阶段看板展示（选题 → 文案/分镜 → 生成制作 → 待确认 → 可发布）
    - 项目增、查（列表分页及按阶段筛选）、改（阶段、进度、标题、备注）、删（二次确认）
    - 本地 JSON 文件持久化（启动自动初始化、原子写入、重启不丢失）
    - 桌面端拖放改阶段 + 触屏/键盘点击改阶段
    - 手机端（`375px–430px`）五列横向滑动布局
    - 原生 Node.js HTTP 服务同源托管前端静态资源与 `/api/v1/*` 接口
    - 基础健康检查接口供部署探活
    - 自动化验收测试与 Altare SSH Linux VPS（Node.js + systemd）部署支撑
  - **不做什么（v1 范围外）**：
    - 不做用户登录、注册、多租户或 RBAC 权限系统
    - 不做视频/图片文件上传、存储、预览或转码
    - 不对接外部 AI 生成平台（文案/配音/视频自动生成）
    - 不做关键词搜索、标签、评论、历史版本审计或协同编辑（项目列表支持按既有阶段枚举筛选）
    - 不做多进程/多实例分布式部署或外部数据库接入
    - 不引入前端框架/打包器（React、Vue、Vite、Tailwind 等）或后端 Web 框架（Express、Fastify、Koa 等）

## 系统结构

```mermaid
flowchart LR
  User["桌面端 / 手机端浏览器"] -->|"同源 HTTP（页面 + /api/v1/*）"| Server["Node.js 22 原生 HTTP 服务<br/>backend/server.js"]
  Server -->|"GET / 和静态文件"| Static["frontend/<br/>index.html + CSS + JS"]
  Server -->|"/api/v1/*"| Router["路由与入参校验层<br/>backend/"]
  Router --> Store["本地 JSON 存储层<br/>（进程内串行队列 + 原子 rename）"]
  Store --> DataFile["DATA_FILE<br/>（默认 data/projects.json）"]
  CI["GitHub Actions CI<br/>Node 22 + npm test"] -->|"PR / main 校验"| Repo["代码仓库"]
  Deploy["GitHub Actions Deploy<br/>environment: production（人工审批）"] -->|"SSH + systemd"| VPS["Altare Linux VPS<br/>发布目录与 DATA_DIR 隔离"]
```

- **单一服务同源部署**：后端原生 `http` 服务同时承担静态文件托管与 REST API 服务，浏览器通过同一域名/端口访问页面并使用相对路径调用 `/api/v1/*`，避免额外配置反向代理转发规则或跨域。
- **数据与代码分离**：生产环境（Altare VPS）中，本地 JSON 数据目录置于发布版本目录之外，重新部署或回滚代码不会覆盖、清空已有看板数据。

## 模块划分

| 模块 | 职责 | 目录 / 入口 | 负责人角色 |
| --- | --- | --- | --- |
| 前端看板 | 五列看板渲染、新增/编辑/进度/删除（二次确认）交互、拖拽与点击改阶段、加载/空态/错误态处理、手机端横向滑动适配、安全渲染（防 XSS） | `frontend/`（入口 `frontend/index.html`） | 前端工人（TASK-003） |
| 后端服务入口与静态托管 | 读取环境变量、启动 HTTP 监听、优雅退出、路由分发、托管 `frontend/` 静态文件（含防路径穿越与 MIME 映射）、统一错误兜底与脱敏日志 | `backend/`（入口 `backend/server.js`） | 后端工人（TASK-002） |
| 业务路由与校验 | 解析 `/api/v1/*` 请求、校验请求头/体大小/JSON 格式/字段约束、统一返回 JSON 与规定错误码 | `backend/` | 后端工人（TASK-002） |
| 本地 JSON 持久化 | 启动初始化目录与空数组文件、数据完整性校验、进程内串行写队列、同目录临时文件 + `rename` 原子写入 | `backend/`（数据文件默认 `data/projects.json`） | 后端工人（TASK-002） |
| 自动化验收测试 | 启动隔离端口与临时数据目录的服务实例、API 正常/异常路径集成测试、静态安全边界测试、前端契约/样式规则校验 | `tests/`（接入 `npm test`） | 测试（TASK-004） |
| CI/CD 与部署脚本 | PR/main CI 校验、production 人工审批部署、SSH + systemd 发布/健康检查/失败回滚 | `.github/`、`deploy/`（以 TASK-005 为准） | DevOps（TASK-005） |

> 后端内部文件拆分（如 `routes.js`、`validation.js`、`store.js`、`static.js`）由后端工人在 `backend/` 内合理组织，仅入口文件 `backend/server.js` 为对外固定约定。

## 阶段枚举与显示顺序

五列阶段枚举值与显示顺序全项目唯一确定，前后端与测试必须严格一致，禁止自行增删或改名：

| 顺序 | 枚举值 (`stage`) | 中文显示名 | 说明 |
| --- | --- | --- | --- |
| 1 | `idea` | 选题 | 灵感收集与选题池 |
| 2 | `script` | 文案/分镜 | 脚本撰写与分镜拆解 |
| 3 | `production` | 生成制作 | 素材生成、拍摄与剪辑制作 |
| 4 | `review` | 待确认 | 成片审核与修改确认 |
| 5 | `ready_to_publish` | 可发布 | 已确认完成，等待发布 |

## 数据模型

### 项目实体（`Project`）

| 字段名 | JSON 类型 | 必填 | 默认值 | 约束与规则 |
| --- | --- | --- | --- | --- |
| `id` | `string` | 服务端生成 | `crypto.randomUUID()` | UUID v4 小写连字符格式（36 字符）；创建后不可修改；客户端应将其视为不透明字符串标识 |
| `title` | `string` | 是 | 无 | 写入前执行 `.trim()`；去空格后长度 `1–100`（按 JS UTF-16 `.length` 计） |
| `stage` | `string` | 否（创建时） | `"idea"` | 必须是上表五个合法枚举值之一，区分大小写 |
| `progress` | `integer` | 否（创建时） | `0` | 必须是 JSON 数值且满足 `Number.isInteger(v) && v >= 0 && v <= 100`；拒绝小数、字符串、布尔、`null` |
| `notes` | `string` | 否（创建时） | `""` | 纯文本字符串；写入前执行 `.trim()`（保留内部换行）；长度 `0–2000`（按 JS `.length` 计）；拒绝 `null` 或非字符串 |
| `created_at` | `string` | 服务端生成 | 当前 UTC 时间 | ISO 8601 UTC 字符串（`new Date().toISOString()`，形如 `"2026-12-20T15:30:00.000Z"`）；只读，不可修改 |
| `updated_at` | `string` | 服务端生成 | 当前 UTC 时间 | 同 `created_at` 格式；创建时等于 `created_at`；每次 `PATCH` 成功写入时更新为当前 UTC 时间 |

### 本地 JSON 文件存储规范

- **文件路径解析优先级**：
  1. 若设置环境变量 `DATA_FILE`（非空），直接使用该路径（相对路径按进程工作目录 `process.cwd()` 解析）。
  2. 否则使用 `path.join(DATA_DIR, "projects.json")`，其中 `DATA_DIR` 默认为 `<repo_root>/data`。
- **文件内容格式**：顶层为 JSON 数组（UTF-8 编码，建议 2 空格缩进方便排查），空状态为 `[]`：
  ```json
  [
    {
      "id": "550e8400-e29b-41d4-a716-446655440000",
      "title": "AI 剪辑工作流第 1 期",
      "stage": "script",
      "progress": 35,
      "notes": "先写 30 秒钩子，补 3 个画面对比",
      "created_at": "2026-12-20T15:30:00.000Z",
      "updated_at": "2026-12-20T15:40:12.123Z"
    }
  ]
  ```
- **启动初始化与损坏保护**：
  1. 启动监听前自动执行 `fs.promises.mkdir(path.dirname(dataFile), { recursive: true })`。
  2. 若目标文件不存在，通过原子写入创建初始空数组文件 `[]`。
  3. 若目标文件已存在，读取并校验其能被 `JSON.parse` 且结果为 `Array`；若文件损坏或不可解析，记录错误日志并以非零退出码终止启动，**禁止静默覆盖损坏文件**，以免误丢历史数据。
- **并发保护与原子写入**：
  1. 维护进程内异步串行写队列（Promise chain / mutex），确保同一时刻仅执行一个写事务，避免并发 `POST`/`PATCH`/`DELETE` 互相覆盖丢数据。
  2. 每次写入先生成同目录临时文件 `${dataFile}.${process.pid}.${Date.now()}.${random}.tmp`，写入完整 JSON 字符串后调用 `flush`/`sync`（可选 `fs.promises.open` + `fileHandle.sync()`）再关闭句柄，最后通过 `fs.promises.rename(tmpPath, dataFile)` 原子替换正式文件。
  3. 若写入过程中失败，尽力删除临时文件且保持原正式文件完整不变，接口返回 `500 INTERNAL_ERROR`。
- **单实例约束**：JSON 文件锁仅在单进程内生效，本服务必须以**单实例单进程**模式运行（Altare VPS 上对应单个 systemd service）。

## 运行环境、静态资源与部署约定

### 运行时与脚本约定

- **Node.js 版本**：Node.js 22 LTS（与 `.github/workflows/ci.yml` 的 `node-version: '22'` 保持一致）。
- **依赖策略**：零第三方运行依赖与构建依赖起步（`package.json` 不引入 Web 框架、数据库驱动或前端打包器）。
- **`npm start`**：由 TASK-002 在 `package.json` 的 `scripts.start` 补充为 `node backend/server.js`。
- **`npm test`**：由 TASK-004 在 `package.json` 的 `scripts.test` 替换为 `node --test`（使用 Node.js 22 内置测试运行器自动运行 `tests/` 下的测试文件，无需第三方测试框架）。

### 环境变量

| 变量名 | 必填 | 默认值 | 说明 |
| --- | --- | --- | --- |
| `PORT` | 否 | `3000` | HTTP 监听端口，须为 `1–65535` 的整数；非法值启动失败并报错 |
| `HOST` | 否 | `0.0.0.0` | HTTP 监听网卡地址；Altare VPS/容器建议保持 `0.0.0.0`，本地/CI 测试可传 `127.0.0.1` |
| `DATA_DIR` | 否 | `<repo_root>/data` | 数据文件目录；Altare 生产环境须通过 systemd 配置为发布目录之外的持久化目录（如 `/var/lib/short-video-board`） |
| `DATA_FILE` | 否 | `${DATA_DIR}/projects.json` | 完整 JSON 文件路径；若设置则优先级高于 `DATA_DIR`（便于自动化测试指定隔离临时文件） |
| `NODE_ENV` | 否 | `development` | 运行环境标识（`development` / `test` / `production`），影响日志输出级别或提示，不得在任何环境下把堆栈泄露给 HTTP 响应体 |

> 禁止在仓库代码、文档、测试脚本、systemd 模板或工作流中写入真实服务器 IP、SSH 私钥、密码或 Token。

### 静态资源托管约定（同源）

- **服务归属**：由后端 `backend/server.js` 统一托管 `frontend/` 目录，仅响应 `GET` 与 `HEAD` 方法。
- **路由优先级**：
  1. 以 `/api/` 开头的路径一律交由 API 路由处理；未匹配到的 `/api/*` 路径必须返回 JSON `404 NOT_FOUND`，**不得回退到 `index.html`**。
  2. `GET /` 或 `HEAD /` 返回 `frontend/index.html`。
  3. 其余路径按相对路径映射到 `frontend/` 目录下对应文件。
- **常用 MIME 类型**：
  - `.html` → `text/html; charset=utf-8`
  - `.css` → `text/css; charset=utf-8`
  - `.js` / `.mjs` → `application/javascript; charset=utf-8`
  - `.json` → `application/json; charset=utf-8`
  - `.svg` → `image/svg+xml`
  - `.png` → `image/png`
  - `.jpg` / `.jpeg` → `image/jpeg`
  - `.ico` → `image/x-icon`
- **安全与缓存**：
  - 对原始 `req.url` 进行防穿越检查：先剔除 query string，检查原始路径与 `decodeURIComponent` 后路径均不含 `\0` 或 `..` 目录段；再以 `path.resolve(frontendDir, relPath)` 计算绝对路径并校验其严格位于 `frontendDir` 目录内（防止前缀碰撞，例如 `frontend-secret/`，需校验 `resolved === frontendDir || resolved.startsWith(frontendDir + path.sep)`）；若已存在目标文件，再以 `fs.realpath` 校验真实路径不逃逸 `frontendDir`。越界请求一律返回 `403 FORBIDDEN`（JSON 错误体）。
  - 非法的 URL 编码（`decodeURIComponent` 抛异常）返回 `400 INVALID_PARAM`。
  - 静态文件响应默认附带 `X-Content-Type-Options: nosniff`。
  - HTML 文件返回 `Cache-Control: no-cache`（确保发布后刷新即得新版入口），其余静态资源可返回 `Cache-Control: no-cache` 或短缓存（v1 不做文件哈希指纹，建议统一 `no-cache` 避免更新后旧 JS/CSS 缓存不一致）。

### CORS 约定

- 因前后端**同源托管**，v1 默认**不启用 CORS**，不发送 `Access-Control-Allow-Origin: *`，不处理跨域凭证。
- 若未来需要前后端分离部署或独立域调试，须先更新本文档并在「待确认」区确认白名单策略（严禁无条件反射 `Origin` 或配合凭证使用 `*`）。

### Altare 部署目录隔离建议

- 代码发布目录与持久化数据目录严格分离（例如代码放在 `/opt/short-video-board/releases/<sha>` + `current` 软链，数据放在 `/var/lib/short-video-board/projects.json`）。
- systemd service 通过 `Environment=` 或受权限保护的 `EnvironmentFile=` 注入 `PORT`、`HOST`、`DATA_DIR`/`DATA_FILE`、`NODE_ENV=production`。
- 发布脚本切换版本后必须执行健康检查（`GET /api/v1/health` 返回 `200` 且 `status === "ok"`），失败时回滚软链并重启上一版本。

## 关键取舍

| 决策 | 选择 | 理由 | 放弃的方案 |
| --- | --- | --- | --- |
| 前后端技术栈 | 原生 HTML/CSS/JS + Node.js 22 内置 `http` | 严格遵守 `AGENTS.md`「无框架起步」约定，零依赖安装，CI 极快，适合试跑验证多 Agent 流水线 | React + Express（偏离 `AGENTS.md` 且引入构建链） |
| 数据持久化（已拍板） | 本地 JSON 文件（顶层数组 `[]`） | 用户已拍板；无需安装原生数据库驱动或额外服务，在 Altare 免费小内存 VPS 上最省资源，排查数据直观；顶层数组与 TASK-002「空数组文件」描述直接一致 | SQLite（需原生模块或实验特性，试跑阶段过重）、PostgreSQL（需运维外部数据库）、带 `version` 包裹对象（增加首版读写转换） |
| 写入可靠性 | 进程内串行写队列 + 同目录临时文件原子 `rename` | 消除并发写竞争与断电/异常导致半截 JSON 文件损坏的风险，跨 Linux/Windows 均可用 | 直接 `fs.writeFile` 覆写正式文件（易损坏或丢更新） |
| 静态资源托管 | 后端单服务同源托管 `frontend/` | 零跨域配置，本地一条 `npm start` 与线上一个 systemd service 即可完整运行 | 独立前端静态服务器（多进程、需配 CORS 或 Nginx 代理） |
| 更新接口粒度（推荐方案，待最终确认） | 合并为单个 `PATCH /api/v1/projects/:id` | 一次请求可部分更新 `title`、`stage`、`progress`、`notes` 中任意一个或多个字段，前端编辑保存简单且状态一致 | 拆分为 `/stage`、`/progress`、`/meta` 多个子端点（接口冗余、状态同步易分裂） |
| 列内排序（推荐方案，待最终确认） | 按 `updated_at` 降序 → `created_at` 降序 → `id` 升序 | 刚创建或刚修改的项目自动置顶便于反馈；无需维护 `sort_order` 重排事务与冲突处理 | 新增 `sort_order` 持久化拖拽顺序（复杂度明显高于 v1 目标） |
| 鉴权策略（推荐方案，待最终确认） | 首版无登录鉴权 | 个人试跑/内部验证优先跑通全流程；避免在未拍板账号模型前过度设计 | 自建用户表/JWT（超出 v1 范围且易引出新需求） |
| 自动化测试工具 | Node.js 22 内置 `node:test` + `node:assert` | 与 CI 的 Node 22 环境原生匹配，零第三方依赖，可独立启停临时端口与临时数据文件 | Jest/Mocha（额外依赖）、首版强绑 Playwright（CI 环境重且容易 flaky） |
| 项目 ID 格式 | UUID v4（`crypto.randomUUID()`） | 零依赖、无需维护自增序列持久化、避免删数据后 ID 复用导致的并发误操作 | 自增整数 ID（需额外交替保存最大 ID）、时间戳 ID（高并发易撞车） |
| 前端无构建与防 XSS | 禁止用未转义 `innerHTML` 拼接用户输入，统一使用 `textContent` / `createElement` | 原生 JS 下最简单可靠的 XSS 防护方式，无需引入 DOMPurify | 字符串模板拼 HTML（存在 XSS 风险） |

## 非功能要求

### 性能
- 适用规模：面向个人/小团队轻量使用（数百条至千条级别项目数据，JSON 文件通常 `< 1 MB`）。
- 目标响应：本地/内网下常规 CRUD API P95 `< 50 ms`；`GET /api/v1/projects` 默认 `page_size=100`（上限 `200`），避免单次无上限返回。
- 请求体上限：`64 KB`（`65536` 字节），超过立即中止读取并返回 `413 PAYLOAD_TOO_LARGE`。

### 安全
- **入参校验**：后端对所有参数（查询参数、`Content-Type`、JSON 合法性、字段类型、长度、枚举、`0–100` 整数）做强校验；不信任前端校验结果。
- **XSS 防护**：前端渲染用户输入的 `title` 与 `notes` 必须使用 `textContent` 或安全的 DOM API，严禁将用户输入拼入 `innerHTML` / `outerHTML` / `document.write`。
- **路径穿越防护**：静态资源托管必须同时校验原始路径、`decodeURIComponent` 后路径、规范化前缀和真实路径（防软链逃逸）。
- **错误与信息泄露**：未捕获异常与磁盘 I/O 错误统一返回 `500 INTERNAL_ERROR` 与固定友好文案，**严禁**将堆栈、绝对磁盘路径、环境变量或内部对象返回给客户端。
- **密钥与配置**：敏感配置（SSH 私钥、服务器地址/用户等）仅存 GitHub Secrets 或服务器受限环境文件；代码、文档、测试、日志中禁止出现密钥。
- **无鉴权风险告知**：若首版按推荐方案暂不加鉴权，部署到公网 VPS 时任何拿到地址的人都可增删改查数据；仅建议用于非敏感试跑数据，或在前置反向代理层加 Basic Auth / IP 限制。后续若转为正式对外服务，必须另开任务引入鉴权与 HTTPS。

### 移动端适配边界
- 目标视口：覆盖常见手机竖屏宽度 `375px–430px` 及常见桌面宽度 `>= 1024px`（平板宽度 `768px–1023px` 允许平滑过渡）。
- 布局要求（已拍板）：手机端采用**五列横向滑动**（容器 `overflow-x: auto`，可配合 `scroll-snap-type: x proximity`），每列保有合理最小宽度确保标题、进度与操作按钮不裁切、不产生整页横向错位或重叠。
- 交互要求：除桌面端 HTML5 Drag & Drop 外，必须提供不依赖拖拽的**点击改阶段**操作（如「上一阶段/下一阶段」按钮或 `<select>` 阶段选择），按钮热区易于触控（建议至少 `36px–44px` 高）；删除操作必须有明确二次确认。

### 可观测性与健康检查
- **健康检查**：提供轻量只读 `GET /api/v1/health`，返回 `200` 与 `{ "status": "ok", "timestamp": "..." }`，不读取敏感配置，供部署探活与监控使用。
- **结构化日志**：服务启动、停止、监听地址、非 2xx 请求摘要（方法、路径、状态码、耗时、错误码）与内部错误堆栈输出到 `stdout`/`stderr`（交由 systemd journald 收集）；**日志禁止打印完整请求体、Cookie、Authorization 头或敏感环境变量**（防止泄露未来可能接入的令牌或用户长文本内容）。

### 可靠性与演进路径
- 当项目数量超过数千条、需要多实例部署、或需要复杂查询/历史审计时，可将 `backend/` 的存储层模块替换为 SQLite（单机多表/事务）或 PostgreSQL（多实例），对前端与 `/api/v1/*` 接口契约保持向后兼容。

## 待确认

以下事项尚未由用户拍板；本文档已标注推荐默认方案以便评审对齐，未经确认前不得在范围外擅自扩写功能：

1. **更新接口粒度（来源：TASK-001）**
   - 选项 A（**推荐，当前文档按此定稿**）：合并为 `PATCH /api/v1/projects/:id`，支持部分更新 `title`/`stage`/`progress`/`notes`。
   - 选项 B：拆分为 `PATCH .../stage`、`PATCH .../progress`、`PATCH .../meta` 多个子端点。
2. **是否需要鉴权（来源：TASK-001）**
   - 选项 A（**推荐**）：首版暂不加登录鉴权，仅用于个人试跑/非敏感数据，公网部署时提示风险并可选在反代层加防护。
   - 选项 B：首版增加轻量单用户 Basic Auth 或 Bearer Token（须先补 `401`/`403` 鉴权契约与 Secrets 配置再开工）。
3. **列内排序规则（来源：TASK-001）**
   - 选项 A（**推荐，当前文档按此定稿**）：默认按 `updated_at` 降序 → `created_at` 降序 → `id` 升序，不持久化列内手动拖拽顺序。
   - 选项 B：增加 `sort_order` 字段持久化列内拖拽顺序（需新增重排接口与并发事务）。
4. **默认数据文件 Git 忽略策略（来源：TASK-002）**
   - 当前仓库无 `.gitignore`，默认数据文件为 `data/projects.json`。建议调度者另开任务将 `data/` 加入 `.gitignore`（禁止后端工人在 TASK-002 私自修改 `.gitignore`）。
5. **进度编辑控件形态（来源：TASK-003）**
   - 选项 A（**推荐**）：`<input type="range" min="0" max="100" step="1">` 滑块 + 实时百分比显示（兼顾触屏手机与桌面微调）。
   - 选项 B：纯数字输入框 `<input type="number" min="0" max="100" step="1">`（或滑块与数字输入联动）。
6. **切换到「可发布」时是否自动将进度联动为 `100%`（来源：TASK-003）**
   - 选项 A（**推荐**）：不自动联动，阶段与进度彼此独立，完全由用户手动控制。
   - 选项 B：切换到 `ready_to_publish` 时自动将 `progress` 置为 `100`。
7. **前端自动化测试深度（来源：TASK-004）**
   - 选项 A（**推荐**）：首版 CI 采用「Node.js 22 后端 HTTP API 集成测试 + 前端静态/DOM 契约校验」（零外部浏览器依赖）。
   - 选项 B：引入 Playwright 真浏览器 E2E（建议作为后续独立任务单，不阻塞首版试跑）。
8. **域名、HTTPS 与反向代理（来源：TASK-005）**
   - 选项 A：首版通过 `IP:端口` 直连验证流程（仅适合内网或非敏感试跑）。
   - 选项 B（**推荐用于公网长期运行**）：配置域名 + Caddy/Nginx 反向代理启用 HTTPS，后端仅监听 `127.0.0.1:${PORT}`。
9. **GitHub Secrets 清单与服务器 Node.js 版本（来源：TASK-005）**
   - 建议确认仓库 Secrets 至少包含：`SERVER_HOST`、`SERVER_PORT`（如非 22）、`SERVER_USER`、`SSH_PRIVATE_KEY`、`DEPLOY_PATH`、`DATA_DIR`、`APP_PORT`；服务器预装 Node.js 22 LTS。
10. **CI 语法检查方式（来源：TASK-005）**
    - 选项 A（**推荐**）：仅使用 `node --check` 校验 JS 语法 + `npm test`，暂不引入 ESLint 依赖。
    - 选项 B：引入 ESLint 及配置规则（需另行授权修改 `package.json` 依赖）。
