# 配置 Windows 更新签名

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
