# GitPulse · Git 工作洞察

GitPulse 是面向开发者的本地工作记录与复盘工具，优先服务同时维护多个项目的个人开发者。它汇总本机多个 Git 仓库的提交和手动记录，帮助你回顾进展、核对原始变更，生成可编辑的日报、周报与月报。无需配置 AI 即可使用基础统计和报告，也可按人员与团队查看数据。

[产品方向](docs/requirements.md#第十九轮已确认的需求)包括减少重复记录、帮助接续工作和长期积累个人工作历史。[跨项目工作事项与工作接续](docs/work-continuity.md)及[生命周期与报告衔接](docs/work-continuity-next.md)的第一批个人功能已进入开发版，未发布到稳定版。参见[智能整理规则](docs/work-item-intelligence.md)和[工作台交互原型评审](docs/workday-review.md)。运行 `pnpm prototype:workday` 后打开 `docs/preview/workday.html`，用示例数据比较三种布局。

## 开发版个人工作台

第一批已进入 Windows 试用阶段。详见[交付范围与已知限制](docs/workday-closeout.md)和[实施清单](docs/workday-implementation.md)。

1. **早上找回工作**。在本人今日全部项目下，从“上次工作”补进展，或搜索项目、事项、原文和提交编号。“下次继续”可保留计划。七个活跃日没有进展后，在“更早的接续”里恢复。
2. **白天随手记录**。没有仓库也能记录会议、联调和评审。工作台可切换按事项、时间线和提交动态。需要时再改名、合并、移出或完成，撤销最后一次整理会保留原始记录。
3. **只纠正例外**。同号工单跨仓接续需在主项目设置中指定相同的“共享工单空间”。可忽略关联建议，选“不相关”会保留纠正。清除排序偏好不会清除人工决定。可选的“AI 整理”需预览材料并主动发送，采纳时可逐项选择。
4. **下班生成日报**。默认整理提交说明，个人日报可选“按工作事项”，只写当天事实。点“复制进展”可省去统计区，铅笔按钮提供预览、临时改写和可用时的简洁格式。晚到的提交或记录可从“补充日报”核对后另存，旧版保持原样。

[接续与查找](docs/workday-review-round15.md) · [人工纠正](docs/workday-review-round17.md) · [合并与命名](docs/workday-review-round18.md) · [AI 范围](docs/workday-review-round6.md) · [日报补充](docs/workday-review-round21.md) · [重复提交与回滚](docs/workday-review-round22.md)

## Windows 与 macOS 快速开始

[下载稳定版](https://github.com/owen1918x/GitPulse/releases/latest) · [构建、发布和更新说明](docs/desktop.md#签名与更新)

1. macOS 请按芯片下载 arm64 或 x64 的 DMG，把 GitPulse.app 拖入「应用程序」并推出映像。临时签名尚未公证，系统可能阻止首次启动。Windows 用户可使用 x64.exe 安装。确保 Git 在 PATH 中可用。Windows 目录版双击 `release/GitPulse-win-x64/git-statistics.exe`，保留整个目录。应用将直接显示桌面工作台。也可运行同版本 Windows 安装包。
2. 在「添加项目」中选择可信目录，查看扫描预览。可以排除整个目录或单个仓库。确认前不会联网抓取。勾选远程同步的仓库会使用现有 Git 身份执行 fetch，更新远程跟踪引用并清理已删除的远程分支。不会切换或合并本地分支。
3. 在「人员管理」里合并自己的不同邮箱，选择「设为本人」。未设置时请检查筛选栏，默认范围可能包括所有人员。
4. 在「工作台」筛选人员、日期与项目。「统计分析」可以对比周期、查看变更文件和提交详情。点「快速记录」补充会议、评审等没有对应提交的事项。
5. 在「工作报告」按当前范围生成报告。无须配置 AI 即可生成数据报告或整理提交说明。正文可编辑，单独填写的手动补充可以在重新生成时继承。支持复制和导出 Markdown、Word、Excel，PDF 通过打印对话框另存。
6. 若需每天自动生成，在「任务中心」设置时间及无提交时的处理策略。默认关闭窗口后托盘程序继续运行，退出程序后停止执行。下次启动补最近到期的一次。

## 开发版使用说明

- 同一仓库的多份检出可关联为副本。二次开发的项目可指定上游，单独统计自己的改动。同步自上游的提交按哈希或补丁标识识别，详见[派生项目规则](docs/adr/0007-derived-projects.md)。
- 在「项目文件」确认当前仓库副本后，可搜索、查看差异和行归属。保存会直接写入该副本已有的文本文件。遇到磁盘内容变化，请先审阅差异。此入口不支持新建、删除或暂存。
- 在「工作报告 → 报告模板」编辑写作要求，分别设置日、周、月报默认模板。保存模板与设为默认分开操作。生成前可临时改选并预览 AI 输入。
- 在「AI 管理」配置服务、检查授权和查看调用记录。系统设置通过侧栏齿轮打开。当前开发进度见[近期需求复核](docs/client-review-q142.md)。

## 数据和授权

- 首次默认索引最近一年，日期按 Author Date 和配置时区划分。范围缺失时在「系统设置」调整起始日期并同步。浅克隆、失效分支或同步失败会影响历史覆盖。
- 同一逻辑项目内按哈希去重。默认排除合并提交和纯过滤文件提交，机器人默认排除在普通人员统计外。总变更等于新增加删除，净增等于新增减删除。行数用于描述变更规模。
- 数据位于用户目录的 `.gitpulse`。数据库含仓库路径、人员、提交说明、统计、工作记录和报告，备份也包含这些信息。默认不保存完整源码、Diff。系统凭据单独保存，不能靠数据库备份迁移密钥。
- AI 默认不自动调用。在「AI 管理」添加兼容 API 或 Codex，配置模型与推理等级。在「数据与隐私」或「项目管理」对需要的主项目单独开启 AI 授权，两处共用配置。标准模式包含文件路径和文件统计。深度模式另需勾选项目差异授权。预览反映当前索引，生成前同步可能引入新提交。请先确认模型服务和授权范围。过滤规则无法识别所有敏感信息。
- Cursor 可检测和配置。当前无法确保其只读取指定文件，因此不调用 Cursor，也不开放 Agent 自由遍历项目目录。Codex 使用临时目录、只读沙箱和工具限制，需要本机 CLI 支持相应参数。调用本机 Agent 也可能消耗云端额度。
- AI 润色会核对报告生成时和当前的记录归属。记录未关联项目、已删除、改绑，或旧报告缺少原项目快照时，需核对后重新生成才能润色。原报告仍可在本地查看和编辑。
- 报告默认只在本地保存。Slack 使用 Incoming Webhook，实际频道由 Webhook 绑定。先核对频道、最终消息和目标指纹，再点击「确认发送」。本地确认报告、定时任务、补执行均不会发送。发送超时后先核对频道，再决定是否手动重试。
- 仅在可信电脑和可信仓库中使用。正式桌面版不监听网络端口，不提供远程账号和多用户隔离。仓库自定义 Git 配置和本机 Agent 由本机用户负责信任。

## 开发

开发环境使用 Node.js 22.22.3、pnpm 12.29 和 Git。开发服务与桌面应用应使用不同的数据目录。可通过环境变量 `GITPULSE_HOME` 隔离数据。

```sh
pnpm install --frozen-lockfile
pnpm hooks
```

**从源码打开客户端，请运行 `pnpm dev:desktop`。** 首次使用若缺少 Electron 运行时，先执行 `node node_modules/electron/install.js`。关闭窗口默认隐藏到托盘，在托盘菜单中选择退出可结束进程。

| 命令 | 用途 | 默认数据目录 |
| --- | --- | --- |
| `pnpm dev:desktop` | 启动 Electron 和 Vite。Vue、CSS 支持热更新，预加载脚本变化时重载窗口，主进程变化时重启应用，服务和领域包变化时重启后台 | `.local/dev-desktop` |
| `pnpm start:desktop` | 检查源码、依赖锁文件、构建配置与应用归档。缺失或过期时先构建，未变化时直接启动 | 用户目录下的 `.gitpulse` |
| `pnpm dev:web` 或 `pnpm dev` | 先启动 API，再启动 Vite。访问 http://127.0.0.1:5173 ，前端热更新，服务端改动自动重启 | `.local/dev-web` |
| `pnpm start:web` 或 `pnpm start` | 用本地服务托管已构建的页面。先运行 `pnpm build`，再启动并访问 http://127.0.0.1:43127 | 用户目录下的 `.gitpulse` |

开发 Web 的 API 默认使用 43128，构建后的 Web 服务默认使用 43127。若被占用，启动前设置 `GITPULSE_PORT`，开发代理会同步使用该端口。正式桌面版无需 HTTP 端口。桌面开发的 Vite 仅监听本机 5174，可用 `GITPULSE_DEV_PORT` 修改。业务 API 仍走桌面内部通道。桌面与 Web 开发使用各自固定的数据目录，忽略继承的 `GITPULSE_HOME`。桌面开发同时隔离 Electron 配置并禁用系统开机自启。`pnpm start:desktop` 支持自定义 `GITPULSE_HOME`，会拒绝指向开发目录的数据和配置路径。请避免多个进程同时使用同一数据目录。开发模式首次启动显示空工作区，原数据保留在原目录。

运行 `pnpm test:desktop-dev` 可在临时工作区验证桌面开发热更新，详见[桌面启动验收](docs/development-plan.md#桌面启动与热更新)。首次编译失败时保留监听，修正源码并保存即可重试。修改构建工具、依赖或环境变量后请重新启动开发命令。

### 构建与安装

| 命令 | 用途 | Windows x64 默认产物 |
| --- | --- | --- |
| `pnpm build` | 编译 Web 界面和本地服务 | `dist/web`、`dist/server.mjs` |
| `pnpm build:desktop` | 从源码独立构建可直接运行的 Electron 程序，需保留整个目录 | `release/GitPulse-win-x64/` |
| `pnpm build:installer` | 读取上一步的目录，生成可分发的安装向导，支持安装、覆盖升级和卸载 | `release/GitPulse-Setup-版本号-x64.exe` |

运行正式客户端直接执行 `pnpm start:desktop`。如有旧版运行，请先从托盘退出，避免文件锁或单实例机制唤起旧窗口。构建失败时命令会停止。设置 `GITPULSE_RELEASE_DIR` 可切换构建与启动目录。旧命令 `pnpm desktop` 和 `pnpm installer` 分别保留为后两条构建命令的别名。

```sh
pnpm exec playwright install chromium
pnpm lint:fix
pnpm check:full
pnpm build:desktop
node scripts/smoke.mjs
pnpm build:installer
```

保存时 VS Code 通过 ESLint 自动修复。`pnpm format` 与 `pnpm lint:fix` 等价。`pnpm check:full` 依次执行零警告检查、类型检查、单元测试、构建和端到端测试。

## 交互与快捷键

- 按 `Ctrl + K` 或 `⌘ + K` 打开快捷操作，搜索页面、新建记录、打开报告生成表单或扫描窗口。用上下方向键选择，回车打开，Esc 关闭。
- 工作记录编辑时，按 `Ctrl + Enter` 或 `⌘ + Enter` 保存。贡献日历支持上下选择相邻日期、左右切换周、回车查看当天明细。
- 按 Ctrl + Shift + N（macOS 默认 ⌘ + Shift + N）呼出独立记录窗口。Enter 保存，Shift + Enter 换行。若快捷键已占用，在系统设置中重新绑定。
- 工作台点击日期展开高级筛选。左右分隔条可拖拽，双击还原。系统设置可选标准或紧凑密度。
- 点击标题栏左侧图标可收起导航，窄屏使用抽屉。顶部可切换跟随系统、浅色和深色。动效遵循系统的减少动态效果设置。
- 在任务中心和系统设置中，修改偏好后可撤销未保存的更改。保存配置前核对定时任务与 AI 授权。

## 设计和验收

运行 `pnpm prototype:desktop` 生成桌面设计原型，再打开 `docs/preview/desktop.html`。原型使用示例数据，与正式客户端分离。

[产品需求](docs/requirements.md) · [术语](GLOSSARY.md) · [架构](docs/architecture.md) · [计划与验收](docs/development-plan.md) · [桌面版](docs/desktop.md) · [本地 API](docs/api.md) · [架构决策](docs/adr)
