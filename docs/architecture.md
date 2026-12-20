# 技术架构

桌面产品使用[独立窗口](adr/0005-desktop-client.md)。开发和浏览器回归测试保留独立 HTTP 入口。

## 已确认的技术方向（Q37–Q40、Q44、Q46–Q49）

- 单仓库、模块化单体，前后端统一 TypeScript。使用 pnpm 管理依赖。
- 前端采用 Vue 3、Vite、Vue Router、Pinia、TanStack Query、VueUse、Tailwind CSS、shadcn-vue、Lucide 和 AntV。
- 桌面端使用 gitpulse://client 自定义协议加载静态资源，将业务请求通过带运行时校验的消息通道交给独立的 Electron utilityProcess 处理。该进程调用 Fastify inject，不监听网络端口，事件流推送任务进度。窗口控制使用受限 IPC。模块包括项目、人员、Git 索引、统计、报告、AI 适配、任务、Slack 和设置。
- SQLite 持久化项目、身份、提交及文件变更、报告版本、模板、调用记录、任务和设置。用迁移脚本管理版本。API Key 和 Slack 凭证单独交给操作系统保护。
- 对 Git、AI Agent 采用进程调用。隔离平台相关的托盘、登录启动、凭证、Agent 探测及打包逻辑。交付目标覆盖 Windows 和 macOS。

## 个人工作事项（第一批）

[实施清单](workday-implementation.md)记录数据兼容和验收范围。共享领域层负责来源识别与归纳，数据库层负责个人整理版本和引用清理，报告引擎把现有统计读取器与工作记录组装成授权视图。工作台使用本地 POST 接口，日报沿用现有任务队列，将同一视图投影到当日来源。

[ADR 0010](adr/0010-work-item-organization.md) 将自动归纳、人工整理与统计归属分开。工作台和报告可以从各自获准的来源组织进展，模型输入仍需独立校验。既有统计、工作记录和报告版本保留各自的事实与时间范围。按 [Q167–Q175](work-continuity-next.md)，来源可被多项引用，状态与接续分别维护。报告按范围筛选来源后组织内容，周期统计独立计算，逐日检查确认内容能否复用。按 [Q176–Q184](work-item-intelligence.md)，记录保存和本地归纳独立于模型。人工决定与可重算建议分开，模型预览在使用前校验来源及权限，结果仅在用户应用后影响整理。

记录保存、改绑、删除由 [notes.service.ts](../apps/server/src/modules/notes/notes.service.ts)编排。事项变更由 [work.service.ts](../apps/server/src/modules/notes/work.service.ts)校验可见版本、核对建议并写入事务。AI 采纳与人工整理共用撤销快照逻辑。

报告规则快照的 noteProjects 保存参与正文的记录 ID 和生成时项目 ID。[润色授权](../apps/server/src/modules/reports/polish.route.ts)核对当前与原项目归属，再检查项目和相关副本的当前授权。缺失或不一致时拒绝预览与调用。旧报告不反推归属，仍可本地读取。工作事项的历史标题不因改绑而改写。

事项整理的三个 POST 接口由 `apps/server/src/modules/ai/work.service.ts` 串联。preview 在本地投影可选材料，run 校验范围并调一次默认服务，apply 校验建议及选择后在同一事务写入个人整理和撤销快照。服务端用进程内随机密钥签名预览及结果，重启后旧预览失效。业务记录只持久化采纳的标题和来源引用。调用历史使用“事项整理”用途。详见[第六轮验证](workday-review-round6.md)。

## 项目关系与编辑边界

- [派生项目](adr/0007-derived-projects.md)独立统计，排除与直接上游及其副本匹配的同步提交。生成报告前按范围同步主项目、副本及生效的直接上游。
- [项目文件](adr/0008-scoped-workspace-file-editing.md)读写针对一个物理副本，不能按统计项目合并写入。用户显式保存与 AI 授权分开处理，AI 不取得写权限。
- [桌面界面与编辑器](adr/0009-chatgpt-desktop-ui-and-editors.md)使用 Pierre 文件树及差异视图、CodeMirror 实时 Markdown 和经过清理的只读渲染。差异组件负责判断实际栏数，项目文件页负责按窗口宽度决定是否收起导航。

## 工程规范（Q49）

前后端通过 ESLint Flat Config 统一检查和格式化。TypeScript、Vue 使用 Antfu 和 Stylistic，CSS、HTML 由 ESLint 调用 Prettier。前端使用 Vitest，端到端使用 Playwright。维护 OpenAPI、README.md、AGENTS.md、领域术语和 ADR。提交遵循 Conventional Commits。

在临时 Git 仓库中验证分支合并、跨分支去重、远程分支、身份合并、跨时区、文件过滤、历史改写及关联副本。测试不修改用户的业务仓库。

## 工程组织（Q50）

pnpm workspace 下，apps/web 和 apps/server 分别承载界面与本地服务。packages 下分为 shared、git-engine、ai-provider、report-engine、database 和 workspace-fs。workspace-fs 负责项目文件的路径校验、读写与搜索。仓库根目录设置 docs、scripts 和 tests。

- [AntV G2](https://g2.antv.antgroup.com/) 渲染图表。服务端使用 Fastify、Zod、Pino、Drizzle ORM、node-cron 和 execa，分别负责 HTTP、校验、日志、数据访问与迁移、调度和子进程调用。
- 前后端统一使用 Vitest。用 [Lefthook 与 commitlint](https://lefthook.dev/examples/commitlint/) 管理本项目提交检查，不向被统计的仓库安装钩子。

## 模块边界（Q76–Q82）

- `apps/web/src/router` 按页面懒加载。页面在 `views/<模块>/index.vue` 组装，模块自己的组件及组合函数就近维护。工作台和统计分析共享 StatisticsView，各自通过插槽加载首次引导或分析明细。查询上下文限定在当前页面。
- `layouts` 管理导航与外壳，`components/ui` 提供基于 Reka UI 的基础组件，`components/charts` 封装 AntV。全局样式按主题、控件、布局、表格等分层，业务样式由所属组件维护。
- `api/http.ts` 封装本地请求和文件下载，`stores` 管理应用状态和项目发现，`client.ts` 为共享导出入口。
- `apps/server/src/app.ts` 组装 Fastify、插件和依赖。按业务拆分 `modules`，路由处理 HTTP，schema 校验输入，service 处理业务流程。跨应用的领域逻辑放入 `packages`，不反向导入应用。
- `apps/desktop/src/main` 负责 Electron 生命周期和系统集成，构建与验证见[桌面版](desktop.md)。共享 ESLint、TypeScript 和 commitlint 配置放在 `tooling`。

## 数据边界与性能（Q62–Q64）

本地单用户服务仅允许本机访问，防止未授权网页调用。数据库、日志、AI 缓存及备份默认不留存完整 Diff 或源码。性能目标与并发默认值见[需求文档](requirements.md)第六轮。

## 实现与验证

- 桌面版使用 Electron 主窗口、快速记录窗口和托盘面板。Windows x64 提供可移动目录与 NSIS 安装包，macOS 待实机验收。
- SQLite 用 Node.js 内置驱动访问，Drizzle SQL 负责迁移语句构造，统计查询用预编译 SQL。当前模式版本为 2，覆盖索引用于跨项目作者查询。可重建的 stat_rollups 表及其失效触发器与 v2 兼容，首次安装到已有 v2 库前备份并以事务创建，恢复备份后清空。聚合按仓库和查询条件复用，日期、规则或全局作者映射变化时重算，跨仓归并保留原始排序。详见[增量统计实测](incremental-performance.md)。激活增量提交和替换完整索引都通过事务完成。
- 运行中的任务通过 SSE 通知页面。AI 试运行通过任务状态接口读取增量文本。页面使用 Pinia 跟踪新项目、TanStack Query 管理统计缓存，按钮基于 Reka UI 和 Tailwind 定制。
- 本机 Agent 需通过能力检测。Codex 受限调用以临时目录、只读模式和工具禁用参数运行。Cursor 调用和开放目录分析在无法确认读取权限边界时保持关闭。
