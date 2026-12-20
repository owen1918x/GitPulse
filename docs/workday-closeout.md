# GitPulse 个人工作台第一批收尾

2026-12-21，Windows x64 开发试用版。整体审查以 develop 上的 7ccf921 为基线，包含已跟踪变更和全部新增源码、原型、测试与文档。依据[需求 Q154–Q193](requirements.md#第十九轮已确认的需求)、[领域术语](../GLOSSARY.md)、[架构](architecture.md)和 [ADR 0010](adr/0010-work-item-organization.md)。

## 交付边界

[W1–W6](workday-implementation.md)完成。可从本人单日工作台查看事项、时间线和提交，按需接续、补记、整理、撤销，生成或补充个人日报。默认本地处理，AI 建议需主动发送并逐项选择。历史按原有范围与快照规则读取。旧库不批量回填。

第 23 轮及后续优化暂停，项目名与技术前缀的展示不再调整。全量回归、P2、macOS 验收和正式发布不在本次交付范围。分段引用、批量回填及周月报按事项重组仍未交付。

## Standards

- 权限边界。原稿的记录改绑后，仅凭当前项目可能把旧正文发往模型。违反 ADR 0010 的授权隔离要求。[报告生成](../packages/report-engine/index.ts)现在冻结记录所属项目，[润色](../apps/server/src/modules/reports/polish.route.ts)在预览、发送验证时检查归属和授权。项目无法核对的旧稿保留本地功能，需重新生成才能润色。无工作记录的旧稿沿用提交授权检查。
- 模块职责。按架构约定，将保存、改绑、删除和事项写事务从 HTTP 路由移到 [notes.service.ts](../apps/server/src/modules/notes/notes.service.ts) 与 [work.service.ts](../apps/server/src/modules/notes/work.service.ts)。
- 重复代码。人工整理和 AI 采纳原先分别保存版本与撤销信息，已共用 [saveWork](../packages/database/work-items.ts)。分离或删除命名来源后清理失效引用。

## Spec

- Q158、Q175、Q193 的授权边界与规范审查指向同一缺陷。新增[模拟润色测试](../tests/unit/ai.test.ts)，覆盖改绑、预览后再次改绑以及缺少归属的历史快照，确认无模型请求。
- Q176 的回滚语义。在同项目相同标题的提交之间发生回滚时，初稿可能先按同文件归为一项，再合写次数。[报告引擎](../packages/report-engine/progress.ts)在投影前检查完整当日时间顺序，遇到这种情况给该项目提交逐条标时。新增[同文件重做用例](../tests/unit/work-items.test.ts)。
- Q158 的资料不完整提示。[工作台](../apps/web/src/views/dashboard/components/WorkBoard.vue)现在对未置顶的来源缺失事项也明确提示原因，保留可见原文与记录编辑入口，隐藏无法保存的整理操作。

规范轴 3 项、需求轴 3 项，两轴最高风险均为同一处旧稿授权问题。已逐项修复并双线复审，未发现剩余阻断。

## 试用与验证

使用单独的 GITPULSE_RELEASE_DIR 生成 Windows x64 目录包，保留原客户端。试用前退出旧版（包括托盘），保留整个 GitPulse-win-x64 目录，运行 git-statistics.exe。构建输出目录与应用数据目录相互独立，常规启动仍使用已有本地数据，建议先备份。测试使用隔离目录、临时仓库和模拟外部服务。

- pnpm lint、pnpm typecheck、pnpm build 和 pnpm prototype:workday 通过。
- 12 个定向测试文件共 127 项通过。覆盖事项、日报、回顾、AI、迁移、服务、项目生命周期、任务、桌面 IPC、模板和统计页面。
- 工作台、日报补充与报告编辑共 21 项 Playwright 定向测试通过，包括来源不全的未置顶事项。
- pnpm desktop 与 node scripts/smoke.mjs 通过。另在 1000 × 660 的试用包窗口完成按事项生成、补入晚到记录、另存和复制。核对重复计次、原稿保留、否定表述与简洁摘录。未使用真实模型、Slack 或系统剪贴板。

## W7 仍待真实使用

[历史回放](workday-review-round22.md)覆盖 11 个仓库、295 天、2,845 条提交。回放与隔离客户端操作不能代替真实工作日。试用期间按[对照表](workday-implementation.md#w7-连续人工使用记录)记录找回进展用时、日报修改次数、被迫整理次数与重复错误，暂不宣称节省时间。后续以具体试用反馈决定是否重新启动开发。
