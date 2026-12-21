# 接口约定

> 本文档为「短视频制作台」v1 接口契约定稿（TASK-001），与 [architecture.md](./architecture.md) 配套使用。字段名、类型、必填、状态码、错误码、排序与分页规则全部写死，前后端与测试须严格照此实现。**修改任何接口须先改本文档并经架构师与调度者确认，再同步改动代码。**

## 通用约定

- **基础路径**：`/api/v1`
- **编码与格式**：统一使用 UTF-8 JSON；所有 API 响应（`204 No Content` 除外）均返回响应头 `Content-Type: application/json; charset=utf-8`。
- **请求体要求**：`POST`、`PATCH` 请求必须携带 `Content-Type: application/json`（允许带 `; charset=utf-8` 参数）；请求体最大 `64 KB`（`65536` 字节）；顶层必须是 JSON 对象（`{...}`），不得为数组、字符串、数值或 `null`。
- **时间格式**：ISO 8601 UTC 字符串，由服务端通过 `new Date().toISOString()` 生成（例如 `"2026-12-20T15:30:00.000Z"`）。
- **未知字段**：`POST`、`PATCH` 请求体仅处理本文档明确列出的可写字段（`title`、`stage`、`progress`、`notes`），其余未知或只读字段（如 `id`、`created_at`、`updated_at`）予以忽略。
- **阶段筛选规则**：`GET /api/v1/projects` 可使用 `stage` 查询参数筛选单个阶段。省略 `stage` 或指定 `stage=all` 表示全部阶段；其他值必须与五阶段枚举完全一致（区分大小写）。非法值返回 `400 INVALID_PARAM`。筛选先于固定排序及分页执行；`total` 是筛选后的总数，响应结构保持 `items`、`total`、`page`、`page_size`。
- **分页规则**：列表接口使用查询参数 `?page=1&page_size=100`：
  - `page`：可选，正整数（匹配 `/^[1-9]\d*$/`），默认 `1`。
  - `page_size`：可选，正整数（匹配 `/^[1-9]\d*$/`），范围 `1–200`，默认 `100`（保证常规看板单次请求即可完整加载五列项目）。
  - 响应固定包含 `items`、`total`、`page`、`page_size`。
  - 当 `page` 超过总页数时，不报错，返回 `200` 且 `items: []`（`total` 仍为真实总数）。
  - `page` 或 `page_size` 非法（如 `0`、负数、小数、非数字、超上限 `200`）返回 `400 INVALID_PARAM`。
- **排序规则**：列表接口在阶段筛选后，固定按以下优先级排序（暂不支持自定义排序参数）：
  1. `updated_at` 降序（最新创建或修改的项目排在最前）
  2. `created_at` 降序
  3. `id` 字典序升序
- **鉴权**：v1 首版无登录鉴权（详见 [architecture.md](./architecture.md#待确认)）；前端无需携带 `Authorization` 头或 Cookie。
- **CORS**：同源部署，后端默认不返回 `Access-Control-Allow-Origin` 等 CORS 响应头；前端必须使用相对路径（如 `/api/v1/projects`）发起请求。
- **静态资源托管边界**：非 `/api/*` 请求由同一服务按 `frontend/` 目录托管；以 `/api/` 开头但未匹配的路由必须返回 JSON `404 NOT_FOUND`，不得回退到 `index.html`。路径穿越、MIME、缓存与安全头约定见 [architecture.md](./architecture.md#静态资源托管约定同源)。

## 阶段枚举（`stage`）

五列顺序与枚举值全项目唯一确定，区分大小写：

| 顺序 | 枚举值 | 中文显示名 |
| --- | --- | --- |
| 1 | `idea` | 选题 |
| 2 | `script` | 文案/分镜 |
| 3 | `production` | 生成制作 |
| 4 | `review` | 待确认 |
| 5 | `ready_to_publish` | 可发布 |

## 项目对象结构（`Project`）

```json
{
  "id": "550e8400-e29b-41d4-a716-446655440000",
  "title": "AI 剪辑工作流第 1 期",
  "stage": "script",
  "progress": 35,
  "notes": "先写 30 秒钩子，补 3 个画面对比",
  "created_at": "2026-12-20T15:30:00.000Z",
  "updated_at": "2026-12-20T15:40:12.123Z"
}
```

| 字段名 | 类型 | 可写 | 创建默认 | 约束 |
| --- | --- | --- | --- | --- |
| `id` | `string` | 否（服务端生成） | UUID v4 | 小写连字符格式，客户端视为不透明标识 |
| `title` | `string` | 是（必填） | — | 后端 `.trim()` 后长度 `1–100`（按 JS `.length` 计） |
| `stage` | `string` | 是（可选） | `"idea"` | 必须为上述 5 个合法枚举值之一 |
| `progress` | `integer` | 是（可选） | `0` | JSON 数值且 `Number.isInteger(v) && v >= 0 && v <= 100` |
| `notes` | `string` | 是（可选） | `""` | 纯文本字符串；后端 `.trim()` 后长度 `0–2000`（保留内部换行）；拒绝 `null` |
| `created_at` | `string` | 否（服务端生成） | 当前 UTC | ISO 8601 UTC 字符串，创建后不可变 |
| `updated_at` | `string` | 否（服务端生成） | 当前 UTC | ISO 8601 UTC 字符串，每次 `PATCH` 成功更新为当前 UTC |

## 统一错误响应与错误码清单

所有 `4xx` / `5xx` API 响应（以及静态资源 `403` / `404` / `400` 拒绝响应）均使用统一 JSON 结构：

```json
{
  "error": {
    "code": "INVALID_PROGRESS",
    "message": "progress 必须为 0 到 100 之间的整数"
  }
}
```

| HTTP 状态码 | `error.code` | 触发场景 | 示例 `message` |
| --- | --- | --- | --- |
| `400` | `INVALID_JSON` | 请求体为空、不是合法 JSON、或顶层不是 JSON 对象 | `"请求体必须是合法的 JSON 对象"` |
| `400` | `INVALID_PARAM` | `page`/`page_size` 非法、`PATCH` 未包含任何可更新字段、或 URL 编码非法 | `"至少需要提供一个可更新字段"` |
| `400` | `INVALID_TITLE` | `title` 缺失、非字符串、去空格后为空或超过 100 字符 | `"title 不能为空且长度不能超过 100 个字符"` |
| `400` | `INVALID_STAGE` | `stage` 非字符串或不在五列合法枚举内 | `"stage 必须是合法的阶段枚举值"` |
| `400` | `INVALID_PROGRESS` | `progress` 非数字、小数、NaN、小于 0 或大于 100 | `"progress 必须为 0 到 100 之间的整数"` |
| `400` | `INVALID_NOTES` | `notes` 非字符串（含 `null`）或超过 2000 字符 | `"notes 必须为字符串且长度不能超过 2000 个字符"` |
| `403` | `FORBIDDEN` | 静态资源请求存在路径穿越（如 `/../package.json`） | `"禁止访问该路径"` |
| `404` | `PROJECT_NOT_FOUND` | 指定 `:id` 的项目不存在 | `"未找到指定项目"` |
| `404` | `NOT_FOUND` | `/api/*` 路由或静态文件不存在 | `"请求的资源不存在"` |
| `405` | `METHOD_NOT_ALLOWED` | 路径存在但 HTTP 方法不支持（响应头带 `Allow`） | `"不支持该请求方法"` |
| `413` | `PAYLOAD_TOO_LARGE` | 请求体超过 `64 KB`（`65536` 字节） | `"请求体超过大小限制（64 KB）"` |
| `415` | `UNSUPPORTED_MEDIA_TYPE` | `POST`/`PATCH` 的 `Content-Type` 不是 `application/json` | `"Content-Type 必须为 application/json"` |
| `500` | `INTERNAL_ERROR` | 未捕获异常或磁盘持久化失败（不泄露堆栈与内部路径） | `"服务器内部错误，请稍后重试"` |

> 错误 `message` 面向前端展示与排障，文案可微调但须为清晰中文；测试与客户端逻辑分支判断应以 HTTP 状态码和 `error.code` 为准，不要写死匹配 `message` 文本。

## 接口清单

| 方法 | 路径 | 用途 | 关联任务 |
| --- | --- | --- | --- |
| `GET` | `/api/v1/health` | 健康检查（供部署与监控探活） | TASK-002 / TASK-005 |
| `GET` | `/api/v1/projects` | 分页获取项目列表 | TASK-002 / TASK-003 / TASK-004 |
| `POST` | `/api/v1/projects` | 新增项目 | TASK-002 / TASK-003 / TASK-004 |
| `PATCH` | `/api/v1/projects/:id` | 更新项目（阶段、进度、标题、备注，支持部分更新） | TASK-002 / TASK-003 / TASK-004 |
| `DELETE` | `/api/v1/projects/:id` | 删除项目 | TASK-002 / TASK-003 / TASK-004 |

## 接口详情

### `GET /api/v1/health`

- **用途**：检查服务进程是否存活并可响应 HTTP 请求（不校验数据内容、不暴露敏感信息）。
- **请求参数**：无。
- **成功响应 `200 OK`**：
  ```json
  {
    "status": "ok",
    "timestamp": "2026-12-20T15:30:00.000Z"
  }
  ```
- **错误响应**：
  - `405 METHOD_NOT_ALLOWED`（非 `GET`；`Allow: GET`）
  - `500 INTERNAL_ERROR`

---

### `GET /api/v1/projects`

- **用途**：按固定排序规则分页获取项目列表，供五列看板初始化和刷新使用。
- **查询参数**：
  - `stage`：`string`，可选；省略或设为 `all`（区分大小写）时返回全部阶段；否则必须为 `idea`、`script`、`production`、`review`、`ready_to_publish` 之一，按该阶段筛选。
  - `page`：`integer` 字符串，可选，默认 `1`，须 `>= 1`
  - `page_size`：`integer` 字符串，可选，默认 `100`，须在 `1–200` 之间
- **处理顺序**：先按 `stage` 筛选，再按通用约定固定排序，最后分页；`total` 是筛选后的项目总数。成功响应字段及类型不变。
- **请求示例**：`GET /api/v1/projects?stage=script&page=1&page_size=100`（全部阶段可省略 `stage` 或使用 `stage=all`）
- **成功响应 `200 OK`（有数据）**：
  ```json
  {
    "items": [
      {
        "id": "550e8400-e29b-41d4-a716-446655440000",
        "title": "AI 剪辑工作流第 1 期",
        "stage": "script",
        "progress": 35,
        "notes": "先写 30 秒钩子，补 3 个画面对比",
        "created_at": "2026-12-20T15:30:00.000Z",
        "updated_at": "2026-12-20T15:40:12.123Z"
      }
    ],
    "total": 1,
    "page": 1,
    "page_size": 100
  }
  ```
- **成功响应 `200 OK`（空列表或页码越界）**：
  ```json
  {
    "items": [],
    "total": 0,
    "page": 1,
    "page_size": 100
  }
  ```
- **错误响应**：
  - `400 INVALID_PARAM`（`stage` 不是 `all` 或五阶段枚举值，或 `page`/`page_size` 非法）
  - `405 METHOD_NOT_ALLOWED`（非 `GET`/`POST`；`Allow: GET, POST`）
  - `500 INTERNAL_ERROR`

---

### `POST /api/v1/projects`

- **用途**：新增一个短视频项目并持久化到本地 JSON 文件。
- **请求头**：`Content-Type: application/json`
- **请求体字段**：
  - `title`：`string`，**必填**，去空格后 `1–100` 字符
  - `stage`：`string`，可选，默认 `"idea"`，须为合法五列枚举之一
  - `progress`：`integer`，可选，默认 `0`，须为 `0–100` 整数
  - `notes`：`string`，可选，默认 `""`，去空格后 `0–2000` 字符
- **请求示例（最小必填）**：
  ```json
  {
    "title": "三分钟学会分镜节奏"
  }
  ```
- **请求示例（完整字段）**：
  ```json
  {
    "title": "AI 剪辑工作流第 1 期",
    "stage": "idea",
    "progress": 10,
    "notes": "对比手工粗剪与 AI 初剪耗时"
  }
  ```
- **成功响应 `201 Created`**：
  ```json
  {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "title": "AI 剪辑工作流第 1 期",
    "stage": "idea",
    "progress": 10,
    "notes": "对比手工粗剪与 AI 初剪耗时",
    "created_at": "2026-12-20T15:30:00.000Z",
    "updated_at": "2026-12-20T15:30:00.000Z"
  }
  ```
- **错误响应**：
  - `415 UNSUPPORTED_MEDIA_TYPE`（缺失或非 `application/json`）
  - `413 PAYLOAD_TOO_LARGE`（请求体超过 `64 KB`）
  - `400 INVALID_JSON`（非法 JSON / 空体 / 非对象）
  - `400 INVALID_TITLE`
  - `400 INVALID_STAGE`
  - `400 INVALID_PROGRESS`
  - `400 INVALID_NOTES`
  - `405 METHOD_NOT_ALLOWED`（`Allow: GET, POST`）
  - `500 INTERNAL_ERROR`

---

### `PATCH /api/v1/projects/:id`

- **用途**：更新指定项目的部分或全部可写字段，包括：拖动或点击改阶段、修改进度并保存、编辑标题和备注。
- **路径参数**：
  - `id`：`string`，必填，项目 ID（后端按不透明字符串精确匹配；若 URL 编码非法返回 `400 INVALID_PARAM`；未匹配到任何项目一律返回 `404 PROJECT_NOT_FOUND`，不要对非 UUID 字符串提前返回 `400`）。
- **请求头**：`Content-Type: application/json`
- **请求体字段**（均可选，但**至少须包含下列字段中的一项**，空对象 `{}` 或仅含未知/只读字段返回 `400 INVALID_PARAM`）：
  - `title`：`string`，去空格后 `1–100` 字符
  - `stage`：`string`，合法五列枚举之一
  - `progress`：`integer`，`0–100` 整数
  - `notes`：`string`，去空格后 `0–2000` 字符（传 `""` 表示清空备注）
- **请求示例（仅改阶段）**：
  ```json
  {
    "stage": "production"
  }
  ```
- **请求示例（改阶段 + 进度）**：
  ```json
  {
    "stage": "review",
    "progress": 85
  }
  ```
- **请求示例（编辑标题与备注）**：
  ```json
  {
    "title": "AI 剪辑工作流第 1 期（精简版）",
    "notes": "压缩到 90 秒以内，字幕加高亮"
  }
  ```
- **成功响应 `200 OK`**（返回更新后的完整 `Project` 对象，`updated_at` 刷新为当前 UTC 时间，`id` 与 `created_at` 保持不变）：
  ```json
  {
    "id": "550e8400-e29b-41d4-a716-446655440000",
    "title": "AI 剪辑工作流第 1 期（精简版）",
    "stage": "review",
    "progress": 85,
    "notes": "压缩到 90 秒以内，字幕加高亮",
    "created_at": "2026-12-20T15:30:00.000Z",
    "updated_at": "2026-12-20T16:05:22.456Z"
  }
  ```
- **行为说明**：
  - 每次 `PATCH` 均为原子校验：任一传入字段校验失败时，整个请求失败且**不得部分写入**原项目。
  - 若 `stage` 与 `progress` 分别更新，服务端不做自动联动（如切到 `ready_to_publish` 不会擅自把 `progress` 改为 `100`）。
- **错误响应**：
  - `415 UNSUPPORTED_MEDIA_TYPE`
  - `413 PAYLOAD_TOO_LARGE`
  - `400 INVALID_JSON`
  - `400 INVALID_PARAM`（无任何可更新字段，或路径 ID URL 编码非法）
  - `400 INVALID_TITLE`
  - `400 INVALID_STAGE`
  - `400 INVALID_PROGRESS`
  - `400 INVALID_NOTES`
  - `404 PROJECT_NOT_FOUND`（项目不存在）
  - `405 METHOD_NOT_ALLOWED`（`Allow: PATCH, DELETE`）
  - `500 INTERNAL_ERROR`

---

### `DELETE /api/v1/projects/:id`

- **用途**：永久删除指定项目（前端调用前必须执行二次确认；取消确认不得发起该请求）。
- **路径参数**：
  - `id`：`string`，必填，项目 ID（按不透明字符串精确匹配；未找到一律返回 `404 PROJECT_NOT_FOUND`）。
- **请求体**：无。
- **成功响应 `204 No Content`**：
  - 响应体**为空**（无 JSON 载荷；前端收到 `204` 后**不要**调用 `response.json()`）。
- **错误响应**：
  - `400 INVALID_PARAM`（路径 ID URL 编码非法）
  - `404 PROJECT_NOT_FOUND`（项目不存在，重复删除同样返回 `404 PROJECT_NOT_FOUND`）
  - `405 METHOD_NOT_ALLOWED`（`Allow: PATCH, DELETE`）
  - `500 INTERNAL_ERROR`

## 前后端独立实现速查

### 后端校验顺序建议
1. 路由匹配与 HTTP 方法校验（未匹配 `/api/*` → `404 NOT_FOUND`；路径存在但方法不支持 → `405 METHOD_NOT_ALLOWED` 并设置 `Allow`）。
2. 解析路径参数 / 查询参数（URL 解码失败或 `page`/`page_size` 非法 → `400 INVALID_PARAM`）。
3. 对 `POST`/`PATCH`：`Content-Type` 检查（`415`）→ 边读流边限制 `64 KB`（`413`）→ `JSON.parse` 与纯对象校验（`400 INVALID_JSON`）→ 字段校验（按对应 `INVALID_*` 返回 `400`；`PATCH` 空更新返回 `400 INVALID_PARAM`）。
4. 对 `PATCH`/`DELETE`：在串行写队列内按 `id` 查找项目（不存在 → `404 PROJECT_NOT_FOUND`），原子写入后返回结果。
5. 未捕获异常统一捕获，打印脱敏错误日志并返回 `500 INTERNAL_ERROR`。

### 前端调用约定
1. 全部请求使用相对路径 `/api/v1/...`，不写死 `http://localhost:3000`。
2. `POST`/`PATCH` 固定发送 `headers: { "Content-Type": "application/json" }`。
3. 收到非 `2xx` 响应时，安全尝试解析 JSON 并展示 `body.error.message`（解析失败时回退通用友好提示），不得白屏；拖拽改阶段失败时必须回滚卡片到原列并提示错误。
4. 收到 `204 No Content`（`DELETE` 成功）时直接从本地状态移除卡片，不要调用 `res.json()`。
5. 使用 `textContent` / DOM API 渲染 `title`、`notes` 与错误消息，防止 XSS。
6. 若首屏数据 `total > items.length`（项目超过 100 条），可继续按 `page` 递增拉取或明确提示分页加载；常规 `<= 100` 条场景一次请求即可渲染完整五列。

## 范围外（v1 不提供）

- 单个项目详情接口 `GET /api/v1/projects/:id`（看板列表已返回全部字段）
- 批量导入/导出、批量更新、软删除/回收站接口
- 关键字搜索与多条件筛选参数（如 `?q=`、`?stage=`）
- 列内自定义排序接口（如 `PUT /api/v1/projects/reorder`）
- 认证/登录接口、文件上传接口

## 待确认

下列接口细节待用户最终确认；当前文档已按推荐默认方案写死，若需调整请先改本文档再同步前后端：

1. **更新接口粒度**：当前采用合并接口 `PATCH /api/v1/projects/:id`（**推荐**）；若用户改为拆分 `/stage`、`/progress`、`/meta` 端点，须先修订本文档。
2. **鉴权机制**：当前无登录鉴权（**推荐**用于首版个人试跑）；若后续要求鉴权，须新增 `401 UNAUTHORIZED` 错误码与认证头约定。
3. **列内排序**：当前默认 `updated_at` 降序（**推荐**）；若需持久化列内拖拽顺序，须新增 `sort_order` 字段及对应排序接口。
4. **阶段切换联动进度**：当前 `PATCH` 不自动将 `ready_to_publish` 的 `progress` 置为 `100`（**推荐**保持独立）；若用户希望联动，须明确约定是在服务端还是前端处理。
