# 本地接口

桌面程序使用内部协议 gitpulse://client，不监听 HTTP。以下命令适用于 `pnpm dev:web`，开发 API 默认端口 43128。`pnpm start:web` 默认端口 43127。普通请求必须携带 `x-gitpulse: 1`，浏览器仅支持同源请求。POST 和 PUT 使用 JSON。返回失败时读取 `message`。此标记用于限制网页跨站调用，不提供本机进程间鉴权。

`GET /api/openapi` 由已注册的路由生成 OpenAPI 3.1 路径清单，参数的详细校验定义见各模块 Zod schema。可用以下 PowerShell 命令读取。

```powershell
Invoke-RestMethod -Uri http://127.0.0.1:43128/api/openapi -Headers @{'x-gitpulse'='1'}
```

| 用途 | 路由 |
| --- | --- |
| 读取本地状态、更新偏好 | POST /api/state、/api/config |
| 目录选择、预览与确认 | POST /api/pick、/api/scan、/api/projects |
| 后台同步、控制任务、进度流 | POST /api/sync、/api/task，GET /api/events |
| 查询、工作区和差异 | POST /api/stats、/api/inspect |
| 工作记录 | POST /api/notes/save、/api/notes/delete |
| 报告、版本、状态、导出 | POST /api/reports/generate、/api/reports/edit、/api/reports/state、/api/reports/export |
| AI 润色授权与执行 | POST /api/reports/polish/preview、/api/reports/polish |
| Slack 设置、预览、审核后发送 | POST /api/reports/slack、/api/reports/review、/api/reports/send |
| 核实中断的 Slack 发送 | POST /api/reports/reconcile，传入报告版本 id 和布尔值 received。已收到则保留去重记录，未收到则仅解除该版本的去重限制并要求重新审核。此接口不会发送消息。 |
| AI 服务和输入 | POST /api/ai/detect、/api/ai/secret、/api/ai/models、/api/ai/preview |
| 试运行、调用和进度 | POST /api/ai/trial、/api/ai/run、/api/ai/status |
| 维护与登录启动 | POST /api/maintenance、/api/startup |
| 项目文件：目录、搜索、读取、媒体、Blame | GET /api/projects/:projectId/workspace/files/tree、/files/search、/files/content、/files/raw、/files/blame，参数在查询串中 |
| 项目文件：保存已有文本文件 | PUT /api/projects/:projectId/workspace/files/content，JSON 中必须带读取时的 expectedMtimeMs，force 为 true 时除外。磁盘已变更返回 409 和磁盘快照 |
| 项目文件：工作区差异 | GET /api/projects/:projectId/workspace/diff/refs、/diff/summary、/diff/file，source 为 unstaged、staged、uncommitted、branch 或 commit |
| 项目文件：在资源管理器中显示 | POST /api/projects/:projectId/workspace/files/reveal，仅桌面端可用 |

项目文件的路径一律为项目内相对路径，经 realpath 校验后不得越出项目根目录，也不得进入任何 .git 目录。仅 UTF-8 文本可保存，超过 10 MB、无写入权限或编码不符的文件只读。/files/raw 供图片等媒体标签直接引用，允许不带 x-gitpulse 请求头的同源 GET。

## 查询示例

`POST /api/stats` 接受以下结构。起止日期均包含在统计范围内。ids 与 people 为空表示不额外限制。将 summary 设为 true 只计算汇总，不返回提交明细。默认模式下 total 为可检索的原始记录数，rows 中 reason 非空的记录不计入有效指标。

```json
{
  "filter": {
    "from": "2026-12-01", "to": "2026-12-17",
    "ids": [], "people": [], "team": "", "group": "", "tag": ""
  },
  "offset": 0, "limit": 50, "summary": false
}
```

`POST /api/reports/generate` 接受同样的 filter，加上 kind（日、周、月报或自定义）和 mode（数据、提交或 AI）。template 可选，指定本次使用的报告模板；省略时按 kind 取默认模板，模板不存在时拒绝请求。`POST /api/config` 需要提交完整配置，缺少的字段按新安装的默认值处理。`POST /api/ai/preview` 接受同样的 template，返回完整原文 text 和分段 sections（模板、写作偏好、统一规则及逐批材料）。`/api/ai/models` 和 task 为“连接”的 `/api/ai/run` 接受未保存的 provider 草稿和可选 secret，不写入配置；未填写 secret 时只在地址与保存时一致的情况下使用已保存的密钥。先同步再生成新版本：只同步 filter 范围内的项目及其副本，以及它们生效中的直接上游；filter 不限项目、分组和标签时同步全部。`POST /api/sync` 的 ids 为空表示全部项目，列出主项目时一并同步它的副本。发送需要单独审核，审核令牌五分钟失效，内容、目标、版本或审核状态变化后必须重新审核。

润色预览接收报告 id 与 action（精简内容或调整语气）。界面展示模型、指令和脱敏正文。确认后将同一请求及 token 交给执行接口。令牌一次有效，五分钟后过期。项目授权、正文或模型变化时需要重新预览。结果由用户决定是否写入编辑区。

目录扫描默认返回项目数组。预览请求可提供 `includeRoots: true`，获取 `{ roots, projects }`。其中 roots 为解析短文件名、相对路径和目录链接后的实际扫描根目录。
