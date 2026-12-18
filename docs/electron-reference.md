# GitPulse 桌面端工程实践对照

两个项目都采用 Electron。以下结论来自公开仓库的固定提交，未运行第三方程序，也没有跨项目性能跑分。文中的验收方法是 GitPulse 的建议，不代表上游已有测试或本轮交付结果。

| 参考项目 | 阅读入口 |
| --- | --- |
| Cherry Studio | [f551b09 · electron-vite 构建入口](https://github.com/CherryHQ/cherry-studio/blob/f551b099bc530cc3062c0fd7ad9bad924f43bac9/electron.vite.config.ts) |
| T3 Code | [3a4971e · Electron 桌面包及其依赖](https://github.com/pingdotgg/t3code/blob/3a4971e28aeb7d1e9e3345ce9f9d217c316dcb29/apps/desktop/package.json#L26-L42) |

## 优先借鉴的更新体验

1. **主窗口统一处理下载状态。** Cherry Studio [只向主窗口广播下载进度，并在服务释放时移除监听](https://github.com/CherryHQ/cherry-studio/blob/f551b099bc530cc3062c0fd7ad9bad924f43bac9/src/main/services/AppUpdaterService.ts#L263-L267)。GitPulse 的下载应由主进程持有，设置页只消费状态。切换路由、隐藏或重新打开设置，不能重复下载或叠加监听。已知总量时显示百分比，缺少总量时显示已接收字节。下载结束后单独显示校验、准备重启，避免进度满格被误解为安装成功。
2. **给失败状态提供对应操作。** T3 Code [用纯函数处理状态转移](https://github.com/pingdotgg/t3code/blob/3a4971e28aeb7d1e9e3345ce9f9d217c316dcb29/apps/desktop/src/updates/updateMachine.ts#L51-L97)，区分检查失败与已有下载，独立标明能否重试。GitPulse 可分别呈现网络失败、更新未安装、已恢复旧版。校验失败时必须重新获取可信清单，不能继续安装未验证文件。重启后读取持久化的恢复结果，避免一次失败永久占据提示区。
3. **日志只解释本次变化。** T3 Code [匹配发行版本并限制条目数量与长度](https://github.com/pingdotgg/t3code/blob/3a4971e28aeb7d1e9e3345ce9f9d217c316dcb29/apps/desktop/src/updates/releaseNotes.ts#L183-L223)，在[侧栏按版本展示摘要](https://github.com/pingdotgg/t3code/blob/3a4971e28aeb7d1e9e3345ce9f9d217c316dcb29/apps/web/src/components/sidebar/SidebarUpdateReleaseNotes.tsx#L72-L139)。GitPulse 可在 [发布脚本](../scripts/desktop/publish.mjs) 中预留用户可读的变更摘要，完整哈希保留在发行页。按验签后的版本查找日志，限长、纯文本展示。日志缺失或 GitHub 限流不能妨碍更新。日志不得决定下载地址或安装参数。
4. **分开处理检查时间和提醒时间。** Cherry Studio 的[自动检查调度](https://github.com/CherryHQ/cherry-studio/blob/f551b099bc530cc3062c0fd7ad9bad924f43bac9/src/main/services/AppUpdaterService.ts#L118-L120)引入随机偏移，减少同时发起的请求。GitPulse 用户量较小时优先解决提醒打扰问题。建议按版本保存下次提醒时间，手动检查可立即查看，发现更高版本时不沿用旧版延后记录。用模拟时钟验证跨重启、到期及系统休眠后的行为。

## 构建、打包与发布

| 源码观察 | GitPulse 的取舍与验收方式 |
| --- | --- |
| Cherry Studio 使用[发布草稿](https://github.com/CherryHQ/cherry-studio/blob/f551b099bc530cc3062c0fd7ad9bad924f43bac9/.github/workflows/release.yml#L184-L210)和[可复用的目标平台构建流程](https://github.com/CherryHQ/cherry-studio/blob/f551b099bc530cc3062c0fd7ad9bad924f43bac9/.github/workflows/release.yml#L342-L352)。 | 保留[现有工作流](../.github/workflows/desktop.yml)的三平台矩阵和全部产物校验后发布机制。只有在其他渠道也需要同样构建步骤时再抽取复用流程。对缺包、重复版本、主分支移动做负例测试。 |
| Cherry Studio 在[打包清单中单列归档外资源和差分包选项](https://github.com/CherryHQ/cherry-studio/blob/f551b099bc530cc3062c0fd7ad9bad924f43bac9/electron-builder.yml#L108-L187)。T3 Code 在[临时打包目录处理平台绑定](https://github.com/pingdotgg/t3code/blob/3a4971e28aeb7d1e9e3345ce9f9d217c316dcb29/scripts/build-desktop-artifact.ts#L1642-L1713)。 | 继续用 [ASAR 白名单](../scripts/desktop/check-package.mjs)。以后若引入原生模块，先按系统和 CPU 架构枚举必要文件，再验证目标机加载。避免宽泛放行整个依赖目录或改动开发依赖缓存。 |
| T3 Code 的[发布流程在目标机器启动打包产物](https://github.com/pingdotgg/t3code/blob/3a4971e28aeb7d1e9e3345ce9f9d217c316dcb29/.github/workflows/release-desktop.yml#L728-L780)，不能在构建机运行的目标另设验证任务。 | 保留 Windows 安装与两类 Mac 的 DMG 实测。后续可增加“上一个正式安装包 → 候选版本”的兼容性验证，补足模拟低版本覆盖不到的历史客户端行为。 |
| Cherry Studio 和 T3 Code 都封装了 electron-updater，分别见[更新服务](https://github.com/CherryHQ/cherry-studio/blob/f551b099bc530cc3062c0fd7ad9bad924f43bac9/src/main/services/AppUpdaterService.ts#L1-L8)和[平台适配](https://github.com/pingdotgg/t3code/blob/3a4971e28aeb7d1e9e3345ce9f9d217c316dcb29/apps/desktop/src/electron/ElectronUpdater.ts#L1-L20)。 | 当前不更换更新框架，不改动签名或信任配置。要保留 Windows 按 Electron 版本匹配的 ASAR 更新、macOS 同卷交换和失败回滚。迁移前需证明既有客户端能读取新版本并安全恢复。 |

## 下一轮可验证的性能改进

- **首屏加载。** Cherry Studio 将[图标模块分组](https://github.com/CherryHQ/cherry-studio/blob/f551b099bc530cc3062c0fd7ad9bad924f43bac9/electron.vite.config.ts#L544-L557)，并为[渲染进程和 Worker 共享资源](https://github.com/CherryHQ/cherry-studio/blob/f551b099bc530cc3062c0fd7ad9bad924f43bac9/electron.vite.config.ts#L207-L234)配置构建入口。先在同一台机器用相同隔离数据集冷启动 GitPulse 发布包十次，记录进程启动到工作台可操作的耗时中位数、最慢值和首屏脚本字节数。若首屏确实加载了非必要图表代码，再按需拆分。同步记录首次打开统计页耗时，防止只把延迟转移到下一次点击。
- **大包下载。** 在隔离环境分别模拟有总长、分块传输、中途断网及校验失败，记录主进程峰值内存和每秒进度事件数。若大包导致明显峰值，考虑边写临时文件边计算摘要，保持大小上限、校验后才能交接、失败清理与同卷替换。先测现有实现，再决定是否增加磁盘处理复杂度。
- **工程回归。** 参考 Cherry Studio 的[调度测试](https://github.com/CherryHQ/cherry-studio/blob/f551b099bc530cc3062c0fd7ad9bad924f43bac9/src/main/services/__tests__/AppUpdaterService.scheduler.test.ts)和 T3 Code 的[更新测试工具](https://github.com/pingdotgg/t3code/blob/3a4971e28aeb7d1e9e3345ce9f9d217c316dcb29/apps/desktop/src/updates/updatesTestHarness.ts)，用模拟时钟和可控响应流做快速单测，目标系统再跑真实安装与失败回滚。可在 CI 汇总产物大小、耗时和失败阶段，不收集用户仓库信息与更新响应正文。
