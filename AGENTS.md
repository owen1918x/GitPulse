# GitPulse 开发指南

- 修改前阅读相关需求、领域术语和架构决策。若统计口径变动，同步更新示例、回归测试和文档。
- 使用 pnpm workspace，TypeScript 严格模式。领域逻辑放在 packages 内，前端与本地 API 分别在 apps/web 和 apps/server。
- 外部输入在接口边界校验。Git 命令通过参数数组调用。保留已有的工作树、分支和用户凭证。不要在被统计的仓库里安装工具自身的 Git 钩子。
- 自动化测试使用临时仓库和隔离的 GITPULSE_HOME。模拟模型与 Slack，避免测试调用真实账号。不要将代码差异、密钥、Webhook 地址写入日志或备份。
- 运行 pnpm typecheck、pnpm lint、pnpm test、pnpm build 和 pnpm e2e。桌面改动还要在目标平台运行 pnpm desktop 和 node scripts/smoke.mjs。
- 提交信息遵循 Conventional Commits。勿提交 node_modules、构建产物、数据库和本机配置。
