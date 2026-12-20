# GitPulse 桌面版

独立窗口、托盘、快捷键和本地打包。各阶段状态见[迁移计划](development-plan.md#桌面客户端迁移计划q91)。

## 启动方式

运行 `pnpm dev:desktop` 可从源码构建并打开桌面客户端。运行 `pnpm start:desktop` 可启动打包目录中的客户端。两者都支持在托盘退出。Web 开发与生产预览分别使用 `pnpm dev:web` 和 `pnpm start:web`。数据目录与前置步骤见 [README](../README.md)。

## 安装与使用

Windows x64 用户保留整个 `release/GitPulse-win-x64` 目录，双击其中的 `git-statistics.exe`。macOS 从 Release 下载对应的 DMG。Apple 芯片选 arm64，Intel 选 x64。挂载后把 GitPulse.app 拖入「应用程序」，推出映像后启动。发布目录内置 Electron 运行时、前后端和 SQLite。系统需能从 PATH 找到 Git，本机模型工具按需配置。

默认启动独立窗口，重复启动会唤醒主窗口。关闭窗口后托盘保持运行，系统设置中可改为退出。左键托盘显示今日概览，右键可生成日报、同步、设置登录启动或退出。桌面运行不占用网络端口。

按 Ctrl + K 搜索命令或仓库。默认 Ctrl + Shift + N 快速记录，macOS 使用 ⌘ 替代 Ctrl。快捷键冲突时可在系统设置重新绑定。快速记录按 Enter 保存，Shift + Enter 换行，Esc 隐藏窗口。未保存的草稿仅在窗口存活期间保留。

数据默认保存到用户目录下的 `.gitpulse`。升级前在系统设置中备份，退出托盘程序，再用新版本的完整程序目录替换旧版本。若路径改变，重新设置登录启动。凭证由 Windows 当前用户或 macOS 钥匙串保护，迁移设备需重新配置。

## 主进程与发布边界

electron-vite 构建主进程和沙箱预加载入口，渲染页面由 apps/web 下的 Vite 构建。三个窗口隔离上下文并关闭 Node 集成。窗口命令由 IPC 处理。客户端并行创建工作台和后台服务。入口 HTML、图标及单层 Vite 脚本、样式和字体优先从应用内的 web 目录读取，仍应用内容安全策略。策略允许 wasm-unsafe-eval 与 blob: Worker，供代码高亮和差异视图在后台线程运行。内置字体为 OpenAI Sans、HarmonyOS Sans SC 和 JetBrains Mono。HarmonyOS Sans 按许可原样打包 TTF，发布目录保留 HarmonyOS-Sans-LICENSE.txt，系统设置中注明使用该字体。服务就绪握手完成后，业务请求通过 gitpulse://client 转发至 Fastify inject，使用同一套输入校验和本地存储。

| 职责 | 位置 |
| --- | --- |
| 单实例、应用启动与本机服务组装 | `apps/desktop/src/main/index.ts` |
| 退出时中止任务、关闭事件流和本地服务、释放托盘 | `apps/desktop/src/main/lifecycle.ts` |
| 菜单、图标与 Windows/macOS 交互差异 | `apps/desktop/src/main/tray.ts`、`icon.ts` |
| 目录选择、登录启动、凭证保护和启动错误 | `apps/desktop/src/main/platform.ts` |
| 隔离测试入口与外部测试驱动 | `apps/desktop/src/main/probe.ts`、`scripts/smoke.mjs` |
| 编译桌面入口及本地服务、复制已构建 Web 资源 | `scripts/desktop/build.mjs` |
| 目标平台输出及发布 | `scripts/desktop/output.mjs`、`scripts/package.mjs` |
| 窗口与受限接口 | apps/desktop/src/main/windows.ts、src/preload.ts、src/ipc |

主进程通过 `utilityProcess.fork` 启动独立服务。后台使用 `@gitpulse/server` 访问数据库、Git、模型与任务调度。主进程通过受限通道提供系统加解密、目录选择和登录启动。托盘仅依赖同步、生成报告和唤起窗口等操作。桌面模块不跨层写数据库。运行时只接受固定的工作台、任务、报告页面路径。

## 客户端性能复测

[SQLite 增量统计与 100 轮切页报告](incremental-performance.md)记录跨连接复用、增量重算、内存采样和复测步骤。

[50 个仓库、50 万次提交的性能和内存对比](large-workspace.md)覆盖已索引工作台、连续切页及全年明细分页。使用独立打包目录运行 `pnpm bench:large 3`，再用 `node scripts/desktop/compare-large.mjs <基线目录> <复测目录>` 核对响应摘要和中位数。

[性能对比报告](performance.md)给出了测量边界、原始样本和复测方法。使用专用的 GITPULSE_RELEASE_DIR 运行 `pnpm bench:desktop build 3` 和 `pnpm bench:desktop launch 10`。前者会写入 dist 和指定目录，后者会依次启动独立配置的客户端。请在复测期间暂停其他构建任务。

## 本地构建

在目标平台上，使用 Node.js 22.22 和 pnpm 12，执行以下命令。首次打包可能联网获取当前平台的 Electron 运行时。

```sh
pnpm install --frozen-lockfile
node node_modules/electron/install.js
pnpm build
pnpm build:desktop
node scripts/desktop/check-package.mjs
node scripts/smoke.mjs
pnpm build:installer
```

`pnpm build:desktop` 按当前平台与架构生成程序目录，包含 Electron 运行时。保留完整目录即可用 `pnpm start:desktop` 启动。需要向其他设备分发时，执行 `pnpm build:installer` 从该目录制作 Windows NSIS 安装包或 macOS DMG。此步骤不会重新编译源码。旧命令 `pnpm desktop`、`pnpm installer` 分别兼容以上两步。

更新版本号、源码或更新公钥后，请从 `pnpm build` 开始重新构建。生成安装包时会核对程序目录中的版本和更新公钥指纹。两个构建步骤应使用相同的 `GITPULSE_UPDATE_PUBLIC_KEY`，本地调试可以都留空。默认 Windows 构建未签名，macOS 使用本地临时签名。macOS 构建需要 Xcode Command Line Tools。临时签名没有 Apple 公证，Gatekeeper 可能阻止打开。

本地只需验证桌面打包时，运行 `pnpm test:desktop`。它在独立临时目录执行 `pnpm desktop` 和 `node scripts/smoke.mjs`，关闭正式签名，成功或报错后清理本次目录。强制终止进程可能留下临时文件。

构建时 esbuild 合并服务端依赖，electron-builder 生成 ASAR 与本机可执行文件。发布目录先在同一文件系统内准备完毕，再替换目标。每个输出位置和目标正常保留最近一份手动构建备份。若文件占用导致旧备份无法移走，`.rollback` 会额外记录这些备份，下次轮换时重试。替换自动构建时直接回收已验证的旧缓存。

轮换前会核对完整目录指纹，未登记的历史 `.previous-*`、手动改动的目录、安装包和压缩包均保留。需要长期保存的版本请使用独立的 `GITPULSE_RELEASE_DIR`，各输出位置之间不会互相清理。

冒烟测试在系统临时目录创建 Git 仓库、提交和独立配置，自动选取空闲回环端口，运行桌面程序。探针检查三窗运行、预加载桥、无端口监听、托盘、事件流及入口资源，再通过本地接口扫描、注册测试项目和生成一份普通日报，检查一次提交和一行新增，随后退出。测试不会启动浏览器、使用已有数据库、向模型或 Slack 发出请求。

## 诊断与中断恢复

系统设置展示最近 40 条本机诊断，仅保存事件时间、组件与事件类型。冒烟测试还会主动终止独立后台进程，验证退出状态和异常记录。重新启动后，任务日志列出意外中断的任务。Slack 发送中断显示「结果待核实」，请先核对目标频道。在报告详情二次确认已收到或未收到。确认未收到后可重新审核，应用不会自动补发。

## 签名与更新

日常开发推送到 `develop`。在 [Desktop 工作流](https://github.com/owen1918x/GitPulse/actions/workflows/desktop.yml) 中按需手动验证。合入 `main` 前确保三个目标均通过。

| 事件 | 行为 |
| --- | --- |
| 普通推送到 develop 或其他开发分支 | 不自动构建 |
| 新建、重新打开或更新指向 main 的 PR | 自动验证 Windows x64、macOS arm64 和 macOS x64 |
| 推送或合并至 main | 自动验证三个目标，不发布 |
| 手动运行，version 留空 | 可选 all、macOS、Windows 验证。develop 只能做不使用发布凭据的验证 |
| 手动运行，main 上指定 version | 强制构建所有平台，全部通过再发布并执行三组线上更新测试 |

构建产物保留七天。指向 main 的 PR 保持打开时，继续推送源分支仍会触发 PR 检查。单独推送标签不会触发发布。

正式发布仅允许从 main 手动触发。先按[签名配置](signing.md)准备 release 环境。确保 package.json 已递增版本并通过 main 构建。选择 Run workflow 并在 version 中填写完整三段版本号（不带 v）。留空仅构建。signed 控制操作系统代码签名，独立于正式更新必须使用的 Ed25519 签名。也可从已登录的终端执行以下命令。

```sh
gh workflow run desktop.yml --ref main -f version=0.1.2
```

构建作业只读仓库。发布作业单独取得写入权限，核对 main 提交、版本、标签、公钥签名、文件大小及摘要，先上传到草稿，再比对 GitHub 保存的文件摘要，最后设为 Latest。公开发布后，三个独立作业各使用临时旧版客户端从 GitHub 下载，安装后复查版本和记录。如草稿上传中断，请先检查草稿和标签。已发布的版本请通过更高版本修复，避免覆盖现有更新文件。线上验证失败时可以单独重跑失败的验证作业，不要重复发布。

首次安装需从 [Releases](https://github.com/owen1918x/GitPulse/releases/latest) 下载对应架构的 EXE 或 DMG。未内置发布公钥的旧客户端及普通 CI 构建不能自动升级至首次正式版。

- 准备平台证书 WIN_CERTIFICATE、MAC_CERTIFICATE 及 WIN_PASSWORD、MAC_PASSWORD。macOS 公证还需 APPLE_ID、APPLE_APP_SPECIFIC_PASSWORD、APPLE_TEAM_ID。
- 更新使用独立 Ed25519 密钥对。GITPULSE_UPDATE_PUBLIC_KEY 为 Base64 编码的 DER SPKI 公钥变量，GITPULSE_SIGNING_KEY 为 Base64 编码的 DER PKCS8 私钥。私钥仅用于最后的清单签名步骤。
- 完成安装验收后，将各平台安装包与对应的 gitpulse-平台-架构.json 清单一起发布到版本标签 v主版本.次版本.修订号。签名清单包含版本、文件名和 SHA-256。Windows 同时上传 GitPulse-Update-版本-架构.asar，清单内的 patch 字段绑定该文件的名称、摘要与 Electron 版本。
- 无内置公钥时只提供 GitHub 发行页入口。有公钥的版本可手动检查或开启每天首次启动检查，默认关闭。检查时请求发行清单。设置页有候选版本时还会匿名访问 api.github.com 对应标签的公开日志。日志以纯文本显示，缺失或网络不可用时仍可更新。日志格式见[发布日志约定](releases/README.md)。完整包下载后校验摘要并打开所在目录。Windows 运行时变化时使用完整安装包。macOS 使用完整 DMG 更新。

### 客户端更新体验

- 系统设置的基础设置页可查看当前版本日志。发现新版后展示对应日志。选择「稍后提醒」会在本地记录该版本并推迟一小时，允许取消。若期间重启，到期后会重新检查一次，即使未开启每日检查。手动检查不受延后影响。
- 下载时按任务订阅进度，缺少总长度时只显示已下载量，校验和准备阶段单独显示。自动重启前需保存设置并确认。完整包下载校验成功后才打开所在目录。
- 遇到失败可重新检查、下载完整包或访问发行页。已回滚时会提示恢复结果，确认后不再展示同一次记录。桌面端工程实践见[参考项目对照](electron-reference.md)。

### macOS 应用更新

安装位置必须可写。当前目录位于磁盘映像或系统隔离路径时，请先把应用安装到正常位置。更新时验证 Ed25519 清单和映像摘要，只读挂载对应的 DMG，并检查应用标识、架构、版本及代码签名。已用 Developer ID 签名的客户端只接受相同团队的受信任版本。

客户端在独立临时目录试启动候选应用。预检通过后在同一卷原子交换完整应用包，随后再次验证启动。失败时交换回原应用，不替换用户数据。若交换期间突然断电或系统拒绝回滚，请退出应用并在安装目录中的 GitPulse-Recovery-开头目录查看 README.txt，核对 preflight/GitPulse.app 版本后恢复。若手动安装请先退出菜单栏程序。运行 `pnpm test:mac` 验证当前架构 DMG 安装、模拟升级与回滚，运行 `pnpm test:mac:online` 对照公开 Release 验证更新。线上用例从临时构造的低版本启动，不能替代浏览器下载后 Gatekeeper 首次启动验收。

### Windows 应用更新

在系统设置检查更新，保存所有窗口的工作并确认安装。客户端仅对相同架构、相同 Electron 版本的较新签名资源启用自动安装。更新替换应用归档，系统安装列表中的版本仍对应上次 NSIS 安装的运行时包。应用当前版本以系统设置为准。

1. 下载并校验资源。发现后台任务、下载中断或摘要不匹配时保留原版本。关闭业务进程成功后才允许独立更新进程接管。
2. 更新进程先在独立运行时试启动候选版本，使用临时用户目录和临时数据库验证后台、版本和三窗口。通过后复核摘要、备份原归档，再在同一文件系统原子替换。替换后再次检查。超时或启动失败时恢复旧归档，再启动原客户端。结果显示在系统设置中。
3. 此流程不降级数据库，也不覆盖用户工作记录。升级前仍建议备份。若断电或文件占用导致无法自动恢复，退出 GitPulse 后使用原版完整安装包修复。新版实际用户环境中的后续故障不触发自动降级。

### 验收命令

先运行 `pnpm build`。在 Windows 上执行 `pnpm test:install`，以随机应用标识进行真实 NSIS 安装、覆盖升级和卸载，检查记录与数据库保留。执行 `pnpm test:update`，在独立运行时用临时 Ed25519 密钥和本地模拟发行响应验证更新、健康检查、故障回滚和重启。两个测试均不依赖已发布的 GitHub Release。

## 性能复测

`pnpm exec tsx scripts/benchmark.ts` 使用临时库构建 50 个项目、100 名作者、50 万条分布在近一年的模拟提交，每条涉及两个文件。输出今日明细、昨日汇总、七天汇总、365 天汇总的三次统计耗时。首页首查仅计前三项，计时不包含初始化、网络开销及浏览器渲染。
