# 采用 ChatGPT 桌面风格壳体与多引擎编辑器底座

为显著提升 GitPulse 的桌面原生质感、阅读舒适度及代码/文档查看体验，我们决定全面采用 ChatGPT 桌面端的视觉体系、窗口壳体与开源编辑器底座，替代早期 [DESIGN.md](../../DESIGN.md) 中的 Linear/Raycast 混合视觉方向、蓝紫主色、固定底部状态栏、自绘 Windows 窗口按钮以及纯 `<Textarea>` / 裸 `<pre>` 实现。

## 核心决策

- **原生窗口与浮岛壳体**：Windows 主窗口改用 `titleBarStyle: 'hidden'` + 原生 `titleBarOverlay`（高 `36px`）+ `backgroundMaterial: 'mica'`（设置中提供不透明降级开关），macOS 启用 `vibrancy: 'menu'` 与 `acceptFirstMouse: true`；主界面改为「左侧 `260px` 半透明通顶主导航（折叠为 `0px`，取代原 `66px` 图标轨）+ 中央 `12px` 圆角悬浮主画布（`46px` 融合顶栏 + `0.5px` 内发丝描边）+ 画布内右侧可折叠副面板（业务页承接 `DetailSplit`，`/files` 承接项目文件树）」；取消固定底部状态栏，将 Git 同步状态与 AI/任务告警迁入侧栏左下角状态胶囊，快速记录迁入顶栏快捷按钮。
- **视觉语言与交互细节**：采用纯中性灰阶、黑白反色主按钮、`#0285ff` 强调色、`0.5px` 高分屏发丝线、`16px/10px` 磨砂浮层菜单与 `motion-v` 弹簧动效；为彻底改善 Windows 字体渲染，内置 **`OpenAI Sans`（英数）+ `HarmonyOS Sans SC`（中文多字重）+ `JetBrains Mono`（代码等宽）** 本地字体栈；仅保留单色极简 GitPulse 脉冲字标与标准/紧凑双密度档位；Electron 桌面端按钮/菜单采用 `cursor: default`（Web 与文本链接保持 `pointer`）；低频系统设置（4 个分区）迁入 `20px` 圆角双栏 `SettingsDialog`（保留 `/settings` 深链），高频业务管理页（AI 管理、任务中心、人员管理）保留独立主导航路由。
- **统一开源多引擎底座（零 React 依赖）**：项目文件树采用 **`@pierre/trees`**；提交差异、报告版本对比与项目文件代码查看/编辑采用 **`@pierre/diffs`**（含 `@pierre/diffs/edit` 与 Shiki Web Worker 池）；Markdown 实时预览编辑统一采用 **CodeMirror 6 + `@lezer/markdown`**（完整预设用于 **项目文件** 与 **工作报告**，轻量 `compact` 预设用于 **工作记录** 与 **快速记录**），分屏与只读渲染复用既有 **`marked` + `dompurify`**。

## 备选方案

- **Monaco Editor + TipTap / ProseMirror**：Monaco 体积大且难以与 Diff 视图共用排版与行内编辑体验；TipTap/ProseMirror 需做 Markdown ↔ 富文本 AST 往返转换，极易破坏原文件缩进、空行与表格对齐导致 Git Diff 噪音，且若仅给工作记录单独引入 ProseMirror 会增加第二套编辑器维护成本。
- **保留原有四宫格壳体 + 蓝紫品牌色**：无法消除传统工具栏堆叠和冷蓝灰观感，且固定底部状态栏会截断浮岛主画布底部圆角闭环。

## 影响与约束

- **Shadow DOM 明暗主题双保险**：`@pierre/trees` 与 `@pierre/diffs` 的 Shadow DOM 默认声明 `color-scheme: light dark`，切主题时 Electron 主进程必须同步设置 `nativeTheme.themeSource`，Web 端通过 `themeType` 与 `unsafeCSS` 注入 `:host { color-scheme }` 兜底。
- **内置字体体积与个人自用边界**：内置 `OpenAI Sans`（提取自本机客户端，仅限个人自用，若未来公开发行需替换为开源 `Inter Variable`）+ `HarmonyOS Sans SC` + `JetBrains Mono`，换取 Windows 与 macOS 完全一致的离线高保真排版。HarmonyOS Sans 许可禁止修改字体文件，只能原样打包三个官方 TTF，安装包因此增加约 25 MB；发布目录保留其许可协议，系统设置中注明使用该字体。
- **侧栏行尾操作**：导航行与置顶项目行目前没有行尾操作，悬停与焦点时的渐进披露（`sidebar-row-focus`）待引入行尾操作时一并实现。
- **回归测试同步更新**：取消底部 `footer.status`、侧栏改 `0px` 折叠、系统设置改 `SettingsDialog` 以及 `QuickNote` 改 CodeMirror 后，须在对应实施阶段同步更新受影响的 Playwright E2E 选择器、`window-probe.ts` 探针与 `windows.ts` 路由白名单（新增 `/files`），保留既有统计口径、键盘焦点恢复与减弱动效约定。
