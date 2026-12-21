# 接口约定（架构师填写，前后端照此实现）

规则：字段名、类型、必填、错误码全部写死；改接口先改本文档并经架构师确认。
通用约定（按项目调整后删除本行提示）：
- 基础路径：`/api/v1`
- 数据格式：JSON；时间用 ISO 8601 UTC；金额用最小货币单位整数
- 分页：`?page=1&page_size=20`，响应含 `total`
- 错误响应统一：`{ "error": { "code": "XXX", "message": "人话说明"}}`
- 鉴权：

## 接口清单
| 方法 | 路径 | 用途 | 关联任务 |
|---|---|---|---|
| GET | /api/v1/example | 示例，替换为真实接口 | TASK-001 |

## 接口详情（每个接口一节，照此格式）

### GET /api/v1/example
- 用途：
- 请求参数：`page` int 可选；`keyword` string 可选
- 成功响应 200：
```json
{ "items": [ { "id": 1, "name": "示例", "created_at": "2026-01-01T00:00:00Z"}], "total": 1}
```
- 错误：400 参数不合法（code=INVALID_PARAM）；401 未登录（code=UNAUTHORIZED）

## 待确认
-
