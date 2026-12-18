# 配置桌面更新签名

更新清单使用独立的 Ed25519 密钥对，客户端内置公钥。Windows Authenticode 证书用于签署程序及安装包，不能代替更新密钥。

## 首次准备

1. 在可信 Windows 发布设备安装 Node.js 22.22.3 和 GitHub CLI，脚本使用 `%ProgramFiles%\GitHub CLI\gh.exe`。执行 `gh auth login --hostname github.com`，使用有权管理 GitPulse 环境变量和密钥的账号。
2. 打开 [GitPulse 的 Environments 设置](https://github.com/owen1918x/GitPulse/settings/environments)，创建或核对 `release` 环境。限制部署到 `main` 并启用发布审批。仅允许可信维护者修改发布流程和发布分支。
3. 在仓库根目录执行 `node scripts/desktop/setup-signing.mjs`。脚本目标固定为 `owen1918x/GitPulse` 的 `release` 环境。配置期间请勿同时从另一台机器或浏览器修改相同设置。

| 类型 | 名称 | 用途 |
| --- | --- | --- |
| Environment variable | `GITPULSE_UPDATE_PUBLIC_KEY` | Base64 DER SPKI 公钥，编译客户端时注入 |
| Environment secret | `GITPULSE_SIGNING_KEY` | Base64 DER PKCS8 私钥，仅用于更新清单签名 |

首次执行会先检查远端，空环境且本地无恢复文件才生成新密钥。脚本先用 Windows DPAPI 加密，写入 `%LOCALAPPDATA%\GitPulseSigning\owen1918x-GitPulse.dpapi` 并验证能够还原，再上传公钥和私钥。私钥经标准输入传给 GitHub CLI。请勿将私钥发到聊天、仓库、日志或命令行参数中。

## 恢复与核对

- 网络中断、上传失败或远端密钥被误删时，在原设备用同一 Windows 用户重跑命令。已有公钥必须与恢复文件一致。
- 检测到已有密钥和变量时不会覆盖。GitHub 不返回私钥值，因此仍需在发布流水线中用公钥验证签名。若只有私钥存在，脚本会停止，须先人工确认原发布公钥。
- 恢复文件依赖原 Windows 用户的 DPAPI 环境。单独复制文件到新电脑不能保证还原。保留该设备和用户配置，切勿把 GitPulse 业务数据备份当作密钥恢复手段。
- 已有客户端信任首次安装时内置的公钥。若原签名私钥彻底丢失，直接换公钥将导致旧客户端拒绝更新，需要通过可信渠道分发带新公钥的完整安装包。

## 系统信任与安装包签名

Windows 和 macOS 共用发布公钥。更新签名能验证已安装客户端收到的文件，但首次下载时操作系统仍会单独检查发布者身份。

- **Windows** 可申请 [SignPath Foundation 的开源签名计划](https://signpath.org/terms)，获批后需对接 SignPath 的构建和审批流程。也可按 [Microsoft 指南](https://learn.microsoft.com/en-us/azure/artifact-signing/quickstart) 注册 Azure Artifact Signing，创建账户、完成身份验证、建立 Public Trust 证书配置。该服务有地区限制。使用托管签名服务时需单独集成，不应把访问令牌填入证书字段。
- **macOS** 使用 Apple 账户[加入开发者计划](https://developer.apple.com/programs/enroll/)，在 Mac 上通过 Xcode 或证书门户申请 [Developer ID Application](https://developer.apple.com/help/account/certificates/create-developer-id-certificates/)，证书需要与私钥配对。将可导出的签名身份导出为带密码的 P12，妥善保管原件。DMG 中的应用以 Developer ID Application 签名。Developer ID Installer 用于 PKG 安装器。
- **工作流配置** 当前 signed 开关会为选中的系统启用平台签名，正式版会构建两个系统。已获授权且可导出的 Windows、Apple 证书分别以 Base64 编码的 PFX 或 P12 存入 release 环境的 WIN_CERTIFICATE、MAC_CERTIFICATE，密码存入 WIN_PASSWORD、MAC_PASSWORD。Apple 公证还需 APPLE_ID、APPLE_TEAM_ID、APPLE_APP_SPECIFIC_PASSWORD（App 专用密码）。硬件令牌或云端托管的不可导出私钥需要改用对应签名服务。不要上传个人登录密码。
- **无平台证书时** 保持 signed 关闭。Windows 未签名，macOS 使用 ad hoc 签名且没有公证。用户可能遇到未知发布者或拒绝启动的提示。成功运行受控测试不能证明 Gatekeeper 会信任互联网下载的文件。
