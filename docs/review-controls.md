# GitPulse 控件与功能复审

## 第一轮

| 审查范围 | 问题与修复 |
| --- | --- |
| 九个页面 | 30 处单选统一用 SelectField，保留数字与空串的原始含义。模型、记录分类、团队和分组用支持自由输入的组合框。 |
| 项目与人员 | 扫描返回时核对目录与窗口，避免过期数据覆盖新选择。清理已失效的团队和分组筛选。 |
| AI、报告与记录 | 限制重复请求，切换服务后清理密钥、模型列表。避免在打开报告或修改记录时静默覆盖编辑内容。 |
| 本地服务 | 模型发送前复查授权，普通设置保存时保留 Slack 专用配置。 |

## 第二轮交叉复审

- 复查项目设置、扫描窗口和目录选择器。异步目录选择和路径校验也需要检查当前窗口。保存过程中限制重复提交和编辑。
- 复查 AI 面板与服务端交互。将配置编辑隔离成草稿，按面板提交，避免测试连接意外保存输入授权。对项目路径和关联变更复核授权，统一处理提示词、预览与日志中的 Slack Webhook。
- 复查报告首次装载、导出与版本选择。载入已有报告时直接初始化内容，导出文件名使用发起操作时选定的格式。

## 验证入口

- [控件回归](../tests/e2e/controls.spec.ts)覆盖键盘、深色模式、数值选择、自定义分类、开关与撤销。
- [报告流程](../tests/e2e/reports.spec.ts)通过用户可见的历史版本控件验证确认状态，并检查实际下载内容。
- [AI 边界](../tests/unit/ai.test.ts)与[服务端集成](../tests/unit/server.test.ts)使用隔离环境，不发送真实 Slack 消息或调用真实模型。

## 组件来源

[shadcn-vue Select](https://www.shadcn-vue.com/docs/components/select) 与 Switch、Popover、Textarea 取自官方 new-york-v4 注册表，适配仓库的图标、别名、颜色和动效。组件源码在 [components/ui](../apps/web/src/components/ui)，保留 [MIT 许可](../apps/web/public/shadcn-vue-LICENSE.txt)。
