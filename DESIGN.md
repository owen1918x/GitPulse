# GitPulse 桌面界面规范

> 本规范基于 [ADR 0008](docs/adr/0008-scoped-workspace-file-editing.md) 与 [ADR 0009](docs/adr/0009-chatgpt-desktop-ui-and-editors.md) 更新：全面采用 ChatGPT 桌面端原生视觉语言、浮岛窗口壳体与开源多引擎编辑器底座，同时完整保留既有的统计口径、业务流程、键盘可达性与隐私边界。

## 方向与窗口壳体

- **视觉体系（用户确认）**：100% 采用 ChatGPT 桌面端纯中性灰阶与克制原生质感，禁用装饰性渐变、发光、重复卡片和无意义的状态徽章。浅色与深色使用相同结构与层次。
- **原生 Electron 主窗口（用户确认）**：Windows 启用 `titleBarStyle: 'hidden'` + 原生 `titleBarOverlay`（高 `36px`，图标色随明暗主题自动切换）+ `backgroundMaterial: 'mica'`；macOS 启用 `titleBarStyle: 'hiddenInset'`、`trafficLightPosition: { x: 16, y: 15 }`、`vibrancy: 'menu'` 与 `acceptFirstMouse: true`。在系统设置提供「窗口透明材质」开关（默认开启，可切换不透明纯色降级）。切换明暗主题时必须同步 `nativeTheme.themeSource`。
- **浮岛三栏壳体（用户确认）**：
  - **左侧通顶半透明主导航栏**：默认宽 `260px`（`240–520px` 可拖宽，`< 120px` 吸附折叠），**折叠为完全隐藏 `0px`**（取消旧 `66px` 图标轨），通过 `motion-v` 弹簧 `{ type: 'spring', duration: 0.35, bounce: 0.1 }` 折展，快捷键 `Ctrl / ⌘ + \`。顶部放置单色脉冲字标与搜索命令入口（`Ctrl / ⌘ + K`），中部为分组导航与可拖拽排序的**置顶项目**（右键直达项目详情、项目文件、统计、提交与报告），底部固定**状态胶囊**（承接 Git 同步状态/一键同步与 AI/任务告警，取代旧固定底部状态栏）、个人身份卡与设置齿轮按钮。
  - **中央悬浮圆角主画布**：左侧 `12px` 圆角 + `0.5px` 内发丝描边，顶部为跨页统一的 **`46px` 融合顶栏**（左侧在侧栏折叠时显示 `PanelLeft` 与搜索钮，紧接后退/前进与当前页标题；中间大面积可拖拽空白区；右侧紧挨 Windows 原生三键安全区放置全圆形 `28px` 按钮：快速记录、主题快捷切换、通知、`PanelRight` 右侧副面板开关）。
  - **画布内右侧可折叠副面板**：8 个既有业务页保留原有右侧详情信息架构（`DetailSplit`），`/files` 页面承接**项目文件**树；统一采用左侧 `0.5px` 发丝分隔、隐藏 `12px` 热区 + `150ms` 悬停延迟拖拽条与 `motion-v` 弹簧折展，由顶栏右上角 `PanelRight` 圆形钮控制。
- **辅助桌面窗与命令面板（用户确认）**：独立透明浮窗**快速记录**（`QuickNote`，`Ctrl / ⌘ + Shift + N`）、**托盘面板**（`TrayPanel`）与应用内命令面板（`Ctrl / ⌘ + K`）同步换装 ChatGPT 浮层语言（大圆角 + `0.5px` 描边 + 三层环境光影）。
- **落地顺序（用户确认）**：Phase 0–2 完成全站 Token、原生窗口壳体、主界面与辅助窗、基础组件库与 `SettingsDialog` 重构 → Phase 3A 升级提交差异（`@pierre/diffs`）、工作报告（CodeMirror 6 Live-Markdown + `@pierre/diffs`）与工作记录/快速记录（CodeMirror 6 `compact` 预设）→ Phase 3B 交付独立 `/files` **项目文件**模块。

## 品牌资产、颜色与层次

- **品牌与图标（用户确认）**：移除旧蓝紫主色，仅保留极简**单色** GitPulse 脉冲字标作为应用身份；图标沿用 `lucide-vue-next`，统一常规尺寸 `16–18px`、`stroke-width: 1.75` 与 `100% / 70% / 50%` 三级透明度层次。
- **核心颜色（基于 CSS `light-dark()` + `color-mix(in oklab)`，由 `apps/web/src/styles/tokens.css` 统一维护）**：
  - 表面层次：主画布 `--color-surface`（浅 `#ffffff` / 深 `#181818`），窗口底层 `--color-surface-secondary`（浅 `#f9f9f9` / 深 `#000000`），代码/次级容器 `--color-surface-tertiary`（浅 `#f8f8f8` / 深 `#212121`），抬升浮层与深色 Tooltip `--color-surface-elevated-secondary`（浅 `#ffffff` / 深 `#212121`）。
  - 前景与边框：正文 `--color-text`（浅 `#1a1c1f` / 深 `#dfdfdf`），次级文字 65%、三级文字 50%；边框采用极低透明前景色（`subtle 5%/4%`、`default 8%/8%`、`strong 12%/16%`），高分屏（`>= 1.5x`）使用 `0.5px` 发丝线 `--hairline`。
  - 交互与语义：主操作按钮为**高对比黑白反色**（浅 `#1a1c1f` 白字 / 深 `#dfdfdf` 黑字）；`#0285ff` 强调蓝仅用于 Switch、焦点环、链接与选中指示；Git/Diff 语义色为绿（新增，行底浅 `15%` / 深 `23%`）、橙（修改）、红（删除，行底浅 `15%` / 深 `23%`）。非零增删行数保留正负号，零值统一显示为 `0`，未知值仍显示为 `—`。数字启用等宽数字 `tabular-nums`。
  - 数据可视化：图表统一采用 5 序列色（`#0285ff`、`#924ff7`、`#04b84c`、`#ffc300`、`#fb6a22`）与 4 级蓝序贡献热力图。
- **Shadow DOM 明暗主题双保险**：`@pierre/trees` 与 `@pierre/diffs` 除跟随 Electron `nativeTheme.themeSource` 外，前端显式同步 `@pierre/diffs` 的 `themeType` 与 `@pierre/trees` 的 `:host { color-scheme }`，防止应用内手动切主题时 Shadow DOM 错跟系统。

## 字体、密度与交互指针

- **字体与光学字重（用户确认）**：为彻底消除 Windows 默认微软雅黑与 Consolas 发虚问题，采用全套内置本地字体栈（离线打包零网络延迟）：
  - **英文与数字**：内置 **`OpenAI Sans`**（`Regular 400`、`Medium 500`、`Semibold 600` 三个 `woff2` 及 `OpenAI Sans Fallback` Metrics Override，约 153 KB）；
  - **中文 UI 与正文**：内置 **`HarmonyOS Sans SC`**（`Regular`、`Medium`、`Bold` 三个官方 TTF，共约 25 MB。许可要求原样分发，不得子集化或转码为 `woff2`；须保留许可协议并在系统设置中注明使用该字体。Windows 上替代微软雅黑，macOS 回退 `PingFang SC`）；
  - **静态字重映射**：每个静态字体文件声明一个字重区间（Regular `1–449`、Medium `450–549`、Semibold/Bold `550–1000`），保证 `430` 界面字重落在 Regular，而不是被向上匹配成 Medium；
  - **代码与 Diff 等宽**：内置 **`JetBrains Mono`**（Variable `woff2`，Windows 上彻底替代 Consolas；macOS 兼容 `SF Mono`）；
  - 全局禁用浏览器伪粗体（`font-synthesis-weight: none`），启用抗锯齿（`-webkit-font-smoothing: antialiased`），Electron 桌面端 `--font-ui-weight: 430`、`--text-sm: 13px`、`--text-xs: 12px`，代码 `12px` 配 `1.8` 倍行高，数字列统一 `tabular-nums`。
- **标准 / 紧凑双密度（用户确认）**：保留 `standard` / `compact` 切换；标准档采用 ChatGPT 桌面尺度（侧栏导航行 `30px` 圆角 `10px`、桌面工具按钮 `28px`、表单控件 `32px`、代码与报告正文宽松行距），文件树标准档行高 32px、密度系数 1，紧凑档行高 28px、密度系数 0.88，切换时保留目录展开和文件选中状态。
- **交互指针（用户确认）**：Electron 桌面端下按钮、菜单项、标签页采用 `cursor: default`（靠 `::before` 独立层悬停底色与 `scale(0.98)` 微反馈）；Web 浏览器访问保持 `cursor: pointer`；所有文本链接与 Markdown 内链接在双端一律显式 `cursor: pointer`；外观像链接的展开/收起标题（`summary`）仍属于控件，使用 `--cursor-interaction`。
- **滚动质感**：顶栏下方采用 5 段 `oklab` 非线性边缘渐隐替代硬分割线；Windows 桌面端默认悬停/聚焦显隐细滚动条。

## 弹窗、控件与系统设置

- **基础组件规范（Reka UI + Tailwind v4）**：
  - `Button` 提供 `solid`（默认，高对比墨色）/ `soft`（`8%`→`12%`→`16%` 半透明填充）/ `outline` / `ghost` / `surface`（浅色极轻描边加浮光、深色内描边）五种变体与 `link`；`tone="danger"` 切换危险色（实心为 `#e02e2a` 红底白字，其余为红字）；形态修饰 `uniform`（等宽高图标按钮）、`pill`（全圆角，水平内边距 ×1.33）、`squircle`（`1.25×` 圆角 + `superellipse(1.5)`）。尺寸 `sm` / `md`（默认，跟随 `--control`：Web `30px`、桌面 `28px`）/ `lg`（`32px`，表单）。
  - 按钮按下时文字与图标始终不动。透明按钮（`ghost`）的悬停与按下底色画在 `::before` 上并做 `scale` 微反馈；实心与描边按钮保留元素自身底色，按下只加深底色、不做背景缩放，因为业务页大量按钮直接覆盖元素背景，改为伪元素底色会让这些覆盖失效。标题栏内按钮通过 `@scope` 强制全圆形 `9999px`。
  - 下拉菜单与右键菜单采用 `90%` 半透明 + `blur(8px)` 磨砂底、`16px` 外圆角 + `6px` 内边距 + `10px` 同心选项圆角 + `0.5px` 发丝描边 + `scale(0.98→1)` 选项高亮。
  - 分段切换器统一采用滑块 **`SegmentedControl`**（同心圆角 `outer - 2px`），复用于报告、项目文件与 Diff 模式切换。
  - Tooltip 为浅黑 `#181818` / 深灰 `#212121` 反色胶囊；加载态采用 `conic-gradient` 渐隐旋转环与节律扫光。
  - 弹窗遮罩为 `--veil` + `blur(3px)` 轻雾；支持长表单头部/底部常驻可见、危险确认默认聚焦取消、`Esc` 分层关闭并恢复焦点，在 `1280 × 650` 下首尾操作可见。视口 `≤ 640px` 时弹窗改为贴底 Sheet（全宽、仅上方圆角、自下滑入，优先于各弹窗自带的宽度）。在非法输入上回车或保存失败时，最上层弹窗以 `shake` 抖动反馈（`utils/shake.ts` 的 `shakeDialog()`，用 Web Animations 叠加在弹窗自身动画之上，减少动效偏好下不播放）。
- **双栏系统设置弹窗（`SettingsDialog`，用户确认）**：将原有 `/settings` 的全部 4 个分区（基础设置、统计规则、数据管理、隐私与权限）整体迁入 ChatGPT 风格居中双栏弹窗（`min(92vw, 1200px) × min(85dvh, 784px)`、圆角 `20px`、左侧雾面导航、右侧 `28px` 轻字重标题）。支持侧栏左下角齿轮随时唤起与 `/settings?tab=...&rule=...` 深链直达定位，保留未保存离开二次确认。基础设置提供外观（系统/浅/深）、信息密度、窗口透明材质开关、桌面更新与本机诊断。

## 核心业务模块与三大新引擎规范

### 项目文件（`/files`，用户确认）
- **导航与入口**：独立路由 `/files`（加入桌面主进程白名单），归入侧栏第一组「工作空间」下「项目管理」紧下方；置顶项目右键菜单与项目详情区提供「查看项目文件」直达入口；直接进入时恢复上次打开的仓库与标签页。
- **物理边界（遵循 [ADR 0008](docs/adr/0008-scoped-workspace-file-editing.md)）**：面向具体本地 **仓库副本**（默认打开 **统计项目** 主仓库，有关联副本时在右侧文件树顶部提供副本/分支切换器，**已移除项目** 不可进入，失效项目链接显示不可用并提供项目管理入口，禁止回退到其他副本打开同名文件）。一期允许用户本人显式 `Ctrl / ⌘ + S` 编辑保存已有文本文件（路径经 `realpath` 校验、禁写 `.git/`、保留 BOM 与 EOL、`mtimeMs` 乐观锁冲突弹 Diff 审阅、> 10 MiB 只读、> 20 MiB 或二进制熔断），右键仅保留打开/看 Diff/复制路径/资源管理器定位；磁盘新建/重命名/删除与 Git Hunk `stage/unstage/revert` 归入二期；AI 保持绝对只读。
- **布局与引擎**：中央主区为 `36px` VSCode 式多标签栏（单击斜体预览 Tab，双击或编辑固定）+ `34px` 面包屑动作条 + 正文区；右侧为默认 `260px`（`200–420px`）可折叠 **`@pierre/trees`** 文件树（`40px` 面板头、按需目录懒加载与可达性剪枝、`Changed files / All files` 双分组、`+N -M` 装饰、Fuzzy/Glob 搜索，快捷键 `Ctrl / ⌘ + B` 折展、`Ctrl / ⌘ + P` 搜索）。视口 `< 1440px` 进入 Markdown 分屏或实际分栏 Diff 时收起主导航。已分屏时缩窄至该范围也触发，单栏 Diff 不触发。冲突审阅沿用相同规则。文件画布宽度小于 680px 时，文件树移至编辑区下方，未打开文件时占满画布。顶栏仍可控制显隐。编辑区宽度小于 520px 时 Markdown 分屏改为上下排列。
- **代码查看/编辑与文件 Diff**：基于 **`@pierre/diffs`**（含 `@pierre/diffs/edit` 与全局单例 Shiki Worker 池），支持未暂存 / 已暂存 / 未提交 / 对比分支 / 对比指定提交 5 种基准、`Auto`（宽 ≥ 900px 且同时含增删行切 Split，否则 Unified）/ `Split` / `Unified` 切换、换行、词级差异、CSS Custom Highlight API 查找替换、跳转行号与 Git Blame 二分浮层；对比双方都有完整文件内容时（项目文件 Diff、冲突审阅），另可隐藏行首行尾空白改动、逐段或一键展开未变更上下文。提交详情等只有补丁的 Diff 仅含 Git 写出的上下文，不提供这两项。Markdown/图片富 Diff 归入二期。
- **Markdown 三态预览与编辑**：默认 **预览（CodeMirror 6 Live-Preview 实时直编）**，可一键无损切换 **源码（`@pierre/diffs/edit`）** 与 **分屏（左源码 / 右 `marked` 渲染）**，切换同步内存草稿并分别记忆滚动位置，分屏左右两侧独立保存，往返 Git Diff 后恢复。支持拖拽选区防跳动、搜索自动展开 URL、Flex 可编辑表格、悬挂缩进列表、代码块语言角标、点击即编辑 KaTeX、Vue `<Teleport>` Mermaid 图表、YAML Frontmatter 折叠与相对路径图片预览。

### 工作台与提交详情

[Q155–Q158](docs/requirements.md#第十九轮已确认的需求) 确认工作台优先服务个人开发者。后续设计要让用户能回想上次进展、随手记录、核对今日工作并汇报。随工作状态调整提示和内容优先级，保持主操作位置稳定，不在编辑中自动切换视图。自动推荐允许忽略，重要内容能查看原始依据。未配置 AI 时保留日常操作入口。

[Q161–Q166](docs/work-continuity.md) 的后续交互沿用工作台。用户可直接阅读归纳、展开依据、纠正关联并撤销，也可切回原始提交时间线。“下次继续”允许复用已有记录，不强制填写下一步。区分“上次进展”和“今天新增”，不要把临时归纳画成逾期待办。

按 [Q167–Q175](docs/work-continuity-next.md)，个人工作台首次按事项展示并记住视图选择。本人今天视图最多直接展示三项主动接续，按最近进展或选择倒序，七个活跃日无进展后收起。接续和当日列表避免重复，收起后保持当日进展可见。取消提醒和完成分别操作，完成可附一句工作记录。历史视图保留按日追溯。

按 [Q176–Q184](docs/work-item-intelligence.md)，原始记录只需正文，保存不等待归纳。用具体来源解释推荐，保留不确定语义。模型建议可比较、选择应用和撤销，不给忽略的建议增加待办角标。[Q185–Q193](docs/workday-review.md) 确认以 A 的接续为主、B 的混合时间线和 C 的来源核对为辅。原型切换条不进入客户端。

当前布局约定如下。
- 主区对齐提交信息，右栏提供周趋势、项目分布和今日记录，常用操作留在标题附近。提交按时段折叠，键盘上下移动，`Enter` 打开详情，`Esc` 关闭。
- 提交详情仍按需从本地读取代码差异（[ADR 0003](docs/adr/0003-on-demand-diffs.md)），渲染底座从裸 `<pre>` 升级为 **`@pierre/diffs`**（支持 Shiki 高亮、`Auto/Split/Unified` 与换行切换）。工作台右栏今日记录单行摘要自动剥离 Markdown 标记，保持干净可读。

### 项目管理、统计分析与人员管理（保留全部既有业务规则与统计口径）
- **项目管理**：列表高亮对应右侧详情，复选框独立控制批量操作；异常原因放在详情操作区下方，近七天变更行数同时给数字；保留原有扫描预览、副本关联与上游二次开发提示（[ADR 0001](docs/adr/0001-commit-accounting.md)、[ADR 0007](docs/adr/0007-derived-projects.md)），并新增「查看项目文件」入口与升级工作区变更差异查看。
- **统计分析**：保留日期/快捷周期、可搜索多选、数据覆盖提示、5 项以内圆环 / 更多项比例条、贡献日历（4 级蓝序色阶）、提交明细分组与吸顶组头、单日 500 条 / 多日 100 条分页、窄宽渐进隐藏列以及重复提交四选一关系确认。
- **人员管理**：保留按 Git 邮箱身份管理、当前查看与批量勾选独立、合并仅改本地统计映射、保留 Git 历史。

### 工作记录与快速记录（用户确认）
- **升级编辑器底座**：`/notes` 的 `NoteEditor` 与独立浮窗 `QuickNote` 均弃用裸 `<Textarea>`，统一复用 **CodeMirror 6 Live-Markdown 轻量 `compact` 预设**（支持粗体/斜体/删除线/行内代码/列表/任务复选框/代码块即时触发、粘贴 URL 自动成链，以及 `@` 快捷绑定所属项目且不残留正文符号，候选菜单仅在无修饰键时接管按键，组合键换行或保存时保留未确认的输入；不做重型 `/` 块级菜单）。底层仍存纯净 Markdown（上限 10,000 字）。
- **交互与渲染联动**：`QuickNote` 保持智能回车（常规文本 `Enter` 保存、`Shift + Enter` 换行、围栏代码块内 `Enter` 换行、`Ctrl / ⌘ + Enter` 随时保存、`Esc` 关闭）；页内编辑 `Ctrl / ⌘ + Enter` 保存、`Esc` 放弃前确认；`/notes` 时间线卡片（`NoteEntry`）升级为轻量 Markdown 渲染，生成报告拼接多行记录时正确缩进续行。

### 工作报告（用户确认）
- 历史按报告系列列出，选中跟随系列并标明具体版本；窄宽将历史移至页头弹层。
- **融合视图结构**：主操作条采用 `SegmentedControl` 提供 **`正文`（默认 CodeMirror 6 Live-Markdown 直编，源码和分屏共用同一编辑实例，保留搜索、选区与撤销历史，分别记忆阅读位置） | `版本对比`（升级为 `@pierre/diffs` `FileDiff`） | `来源`**；「手动补充（重新生成时可保留）」收为正文底部可折叠卡片（轻量 CodeMirror 6 编辑器）；只读与导出预览遵循 `48rem/56rem` 宽阅读排版与连续汉字紧段距。
- 导出主按钮下载 Markdown，旁菜单提供 Word、Excel 明细与打印；本地确认与发送审核分开，统计不完整时明确说明原因。

### AI 管理与任务中心（保留独立主导航页与既有安全边界）
- **AI 管理**保留模型服务、数据与隐私、调用记录及项目授权开关；AI 严格维持只读边界（[ADR 0008](docs/adr/0008-scoped-workspace-file-editing.md)）；报告模板面板保持未保存保护、示例值预览与结果可撤销替换。
- **任务中心**按配置时区分日显示执行记录，保留失败记录与可重试列表分离。

## 动效、无障碍与验收

- **动效规范**：微交互 `150ms`、菜单/浮层退场 `200ms`、弹窗/菜单入场 `240–300ms`（`cubic-bezier(0.19, 1, 0.22, 1)`）、侧栏/右侧副面板采用 `motion-v` `spring(duration: 0.35, bounce: 0.1)`；系统或应用要求减少动态效果时关闭所有非必要过渡；窗口隐藏（`data-document-hidden`）时自动暂停脉冲/旋转等装饰动画省电。
- **全量回归**：对照浅色与深色 × 标准与紧凑密度 × 侧栏/右侧面板展开与折叠 × `1280 × 650` 与 `< 768px` 窗口尺寸；对应阶段同步更新受影响的 E2E 测试与 `window-probe.ts`，按 [开发指南](AGENTS.md) 执行 `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build`、`pnpm e2e` 及桌面端 `pnpm desktop`、`node scripts/smoke.mjs`。
