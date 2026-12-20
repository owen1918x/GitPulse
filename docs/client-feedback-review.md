# 客户端实测反馈逐项复核

本文保留原始反馈及 Q100–Q141 的历史结果。后续变更和当前验收范围见[近期需求复核](client-review-q142.md)。

2026-12-19，Windows x64。依据[已确认需求](requirements.md#第十三轮已确认的需求)和[七项交付计划](development-plan.md#客户端实测改造)。仅使用临时仓库、隔离数据、模拟模型和模拟 Slack。本轮复核范围为客户端业务，开发命令另见[启动验收](development-plan.md#桌面启动与热更新)。

## 最初的 13 项反馈

| 编号 | 验收对象 | 复核结果 |
| --- | --- | --- |
| 1 | 托盘浮层闪烁 | 修复首帧及点击坐标。实测 Windows 任务栏和溢出区，复用、失焦、再次单击、连续触发及 Esc 见 Q128。多显示器仅模拟。 |
| 2 | 筛选面板过密 | 人员、项目按需弹出搜索列表，高级条件分组。图 1 的全量复选框已移除。 |
| 3 | 合并提交进入动态和统计 | Q102、113、114、133、134 统一排除、覆盖、预览与追溯。 |
| 4 | 长下拉缺少搜索 | 数据型选择器默认 8 项起搜索，短列表保留普通选择。键盘验证见 Q103、121。 |
| 5 | 工作台项目不能多选 | 图 2 对应 page-filter.spec.ts，实测跨搜索选择两项、清空禁用、取消保留。 |
| 6 | 项目行选中变形 | 固定行高，背景和标识显示选中，悬停 80ms。短窗口置顶区也能单独滚动。 |
| 7 | 已添加项目不能删除 | 支持停用、移除、恢复与清除本地索引，仓库不删除。见 Q104、115、116。 |
| 8 | 作者过多，关注范围不明确 | 空关注名单不会再切到所有作者。本人、关注、团队、集合、忽略和身份校验见 Q100、101、107–112。 |
| 9 | 热力图格子变长、横向溢出 | 近期和全年方格通过几何检查，极窄分半年按代码核对。 |
| 10 | 选择框抖动 | 下拉使用浮层和轻微位移。侧栏、筛选入口、更新提示布局有回归断言，未逐一录制所有下拉。 |
| 11 | 英文 value 提示 | 图 3 的增删图按业务指标和单位渲染。图 4 的轴刻度、日期更新中占位及图 5 的五个指标入口见 Q106、123–126。 |
| 12 | 侧栏切换形变 | 浅深色测试图标位置、宽度恢复和无水平溢出；图表按稳定后的宽度重算。 |
| 13 | 常用项目来源不明 | 已改手动置顶，支持拖放、右键操作与持久化，见 Q105、117。 |

## 42 项需求证据

表中区分实现检查、自动化覆盖及缺少的实机条件。单测位于 tests/unit，浏览器用例位于 tests/e2e。文件名省略后缀时以对应目录为准。

| 需求 | 实现入口和本轮修正 | 验证与边界 |
| --- | --- | --- |
| Q100 | 反馈 8。人员管理 usePeople.ts 已改为始终默认已关注。空名单显示入口，不自动展示所有作者。保留批量操作、自动化及原始身份。 | people.spec.ts 新增空关注入口断言。lifecycle.test.ts 覆盖关注、忽略与恢复。 |
| Q101 | CommitRules.vue、defaultPeople、workspace.ts、TrayPanel.vue、useReports.ts 共享默认范围。 | page-filter.spec.ts 覆盖页面状态与空关注。托盘默认参数已读代码，未穷举每种组合。 |
| Q102 | 反馈 3。config.ts 默认不计合并、机器人，stats.ts 排除无有效文件，默认保留疑似重复。自定义规则由 rules.ts 编译，统计、报告与 AI 复用有效行。 | statistics-page、report、ai 单测覆盖排除与授权，外部模型为模拟服务。 |
| Q103 | FilterPicker、QuickFilters 和 SelectField 提供跨搜索勾选、长列表检索、工作台直接多选。8 项以上的通用选择框默认可搜索。 | page-filter.spec.ts、analytics-filters.spec.ts 覆盖跨词选择和长分组键盘确认。 |
| Q104 | 反馈 6、7。ProjectList.vue 选择行固定高度且无位移。ProjectRemoval.vue 区分停用、移除、清除，清除需再次确认。jobs.ts 补齐停用主项目后关联副本停止同步。 | jobs、lifecycle 单测验证显式同步副本、保留报告和记录。磁盘仓库不参与删除。 |
| Q105 | 反馈 13。ProjectInspector.vue 手动置顶，AppSidebar.vue 拖放，projects.service.ts 保存顺序并在空时隐藏。 | lifecycle 单测、此前 Windows 拖放实测。重启持久性按数据库读写路径复核。 |
| Q106 | MetricStrip、StatisticsDrill 和 statistics.service.ts 按指标分别查有效记录、增删或总变更排行及活跃项目。 | git.spec.ts 增补五项标题、排序方式与活跃项目入口断言。 |
| Q107 | stats.ts 排除忽略身份和默认机器人。IdentityDetail.vue、IdentityDialog.vue 补充忽略身份不可直接标记本人。 | statistics-page.test.ts、lifecycle.test.ts 覆盖忽略和恢复。未手测全部机器人配置。 |
| Q108 | CollectionsDialog.vue 维护集合和成员。useFilterOptions.ts 供统计和报告选择，CommitRules.vue 可设为默认。 | statistics-page.test.ts 核验集合及空范围。未逐一手测多集合改名。 |
| Q109 | IdentityDialog.vue 和 shared/people.ts 以标识关联身份、关注和集合，疑似同名手动确认，可还原邮箱。 | lifecycle.test.ts 覆盖拆出主邮箱。people.spec.ts 覆盖合并、团队和失败回滚。 |
| Q110 | Welcome.vue、人员目录提供身份引导，filterMemory.ts 提示空范围及失效集合。 | page-filter.spec.ts 核验失效范围不扩大。空团队按代码核对。 |
| Q111 | ReportPlans.vue、tasks/plan.ts、jobs.ts 分别保存计划、校验范围并按本地时间运行。未设本人时独立计划预填已关注且默认停用。 | jobs.test.ts 模拟多计划执行及失效暂停，未实际等待跨日。 |
| Q112 | shared/statistics.ts 仅用已确认身份标识认定本人，杜绝同名误带记录。GenerateForm.vue 可主动纳入记录，报告和 AI 使用同一选择。 | report.test.ts 新增同名、团队与主动纳入检查。jobs.test.ts 覆盖未标记本人。 |
| Q113 | CommitRules.vue 选择字段、匹配方式及项目，settings.route.ts 按逻辑项目和哈希去重后预览。 | statistics-page 单测覆盖正则、命中数量和副本去重，其余方式按 compileRule 分支核查。 |
| Q114 | useStatistics.ts 默认仅请求有效行，MetricStrip.vue 折叠口径与排除入口，CommitList.vue 显示原因。 | statistics-page 单测覆盖分页、排除与有效提交。 |
| Q115 | 项目扫描标记已移除路径，useScan.ts 排除自动添加。恢复沿用原 ID，清除后标记退休 ID、保留记录名称并允许重新关联。 | lifecycle 单测覆盖恢复、清除和历史关联，重新扫描及换绑路径经代码复核。 |
| Q116 | transferPrimary 交换物理索引归属并沿用逻辑 ID、置顶与关联，AI 权限取交集。移除整组和仅移除副本分别处理。 | lifecycle 单测覆盖更换主仓、独立恢复、整体移除和权限收窄。 |
| Q117 | AppSidebar.vue 置顶点击详情，右键提供七项操作。修复短窗口隐藏置顶入口，限制两行并独立滚动。 | projects.spec.ts 增加短窗口滚动和设置位置断言。右键统计有此前 Windows 实测，其他菜单按代码核查。 |
| Q118 | workspace.ts 隔离页面范围，useStatistics 在激活缓存页时重新计算相对日期，支持工作台主动传递。 | page-filter.spec.ts 覆盖切页和重载，跨午夜为代码审查。 |
| Q119 | AnalysisFilters 管理常用筛选的保存、更新、改名、删除和默认值，filterMemory 验证快照，useStatistics 重新解析相对日期。 | page-filter.spec.ts 验证失效快照提醒。feedback-review.spec.ts 覆盖保存、更新、设为默认、改名与删除。 |
| Q120 | AnalysisFilters 按容器宽度折叠快捷日期并预留重置空间，已修窄窗口隐藏重置。高级筛选与对比可从工具栏打开。 | analytics-filters.spec.ts 检查 1100px 窗口、日期与高级条件。 |
| Q121 | FilterPicker 在直接及嵌套模式均暂存，Enter 或明确确认才提交，取消、外部点击及 Esc 放弃。 | analytics-filters.spec.ts 增补内层确认后再次勾选并取消，page-filter.spec.ts 覆盖工作台取消。 |
| Q122 | ContributionGrid 限制边长，全年窄屏分半年，区分未知和零值，保存着色指标。补齐完整无提交日的悬停字段，显式固定行列等长。 | git.spec.ts 断言近期和全年方格、宽度及无溢出，极窄分段为代码审查。 |
| Q123 | buckets 自动切换日周月季，TrendCharts 可手选，Chart.vue 按实际宽度取含首尾的刻度，跨年显示年份。 | chart-buckets.test.ts 验证 31/32、120/121、730/731 天及周期边界。 |
| Q124 | Chart.vue 使用主题颜色与数字单位，处理英文字段回退、未知值及数值列右对齐，MetricStrip 对覆盖不足禁用涨跌。 | git.spec.ts 验证图表渲染，悬停位置和全部主题组合未自动化。 |
| Q125 | useStatistics 按路由记录明细，StatisticsDrill、CommitList 处理查询、排序、详情与返回，保留父页筛选及滚动位置。 | git.spec.ts 验证图表分布、对比、五项指标、详情、返回及日期不变。statistics-cache.spec.ts 验证上周期明细截止时刻与统计一致，返回保留搜索和分页。滚动偏差未逐像素测量。 |
| Q126 | motion.css、DetailSplit、MiniTrend 和 useStatistics。详情改为 130ms 淡入，迷你图仅首次入场。相同范围静默刷新保存原有统计与列表，条件变更有固定提示。 | statistics-cache.spec.ts 人为推迟响应，验证上次结果及新结果。动画时长按 CSS 和图表配置审查。 |
| Q127 | shell.css、responsive.css、useChart.ts。侧栏 200ms，固定图标和文字，尺寸稳定后重建图表刻度，保留用户宽度。 | feedback-review.spec.ts 验证两种主题切换后图标位置、262px 宽度恢复和无溢出。navigation.spec.ts 覆盖减少动态效果。 |
| Q128 | windows.ts、tray-position.ts、TrayPanel.vue。等待完成首帧，按点击时的托盘图标定位，不再给原生面板叠加入场动画。同范围读取失败保留数据并明确标注，切换人员和日期后清空。 | Windows UI Automation 助手调用真实任务栏通知区域。单屏 3440×1440，工作区底边 1392，面板 360×430，弹出坐标 (2991,952)，重复调用相同窗口，失焦和 Esc 隐藏。tray-position.test.ts 模拟负坐标和跨屏。feedback-review.spec.ts 覆盖刷新失败和范围改变。缺少第二块实屏，未逐帧测量。 |
| Q129 | migrations.ts 升级保留旧身份和历史，唯一本人自动关注，歧义人员待核对并停用旧任务。Welcome.vue 提供一次性入口。 | migration.test.ts 覆盖旧库、同名、历史报告、回滚与重复启动。 |
| Q130 | resolvePeople 合并人员与集合、与团队取交集，stats.ts 核对项目、分组、标签、时间，忽略及排除优先。 | statistics-page 单测覆盖集合重复、空集合、团队交集和跨项目过滤。 |
| Q131 | FilterPicker 限定当前匹配的非动态选项，清空禁止确认，显式全部允许无条件。AnalysisFilters 可恢复默认或单独移除条件。 | page-filter.spec.ts 和 analytics-filters.spec.ts 覆盖清空禁用、重置及移除分组保留标签。 |
| Q132 | planScope 按当前项目及作者重新解析固定与动态范围，失效计划暂停。旧日报缺少有效本人或身份变更时暂停任务及自动 AI。手动范围由 ScopeFields.vue 提示。 | statistics-page.test.ts、jobs.test.ts 覆盖被忽略人员、关联项目及失效任务。 |
| Q133 | stats.ts 一条提交只扣一次，累计原因和命中规则位置，CommitList.vue 按位置跳转 CommitRules.vue，重名规则亦可区分。 | statistics-page 新增重名、停用和跨项目规则下标断言。projects.spec.ts 增加焦点与可视区域断言。 |
| Q134 | CommitRules.vue 逐项目设置合并、机器人和智能去重，未指定时继承，文件过滤与自定义排除独立执行。 | statistics-page 单测验证合并覆盖与自定义规则同时生效。 |
| Q135 | stats.ts 按统计时区汇总并对区间文件、活跃项目去重。buckets 统一按自然周期计算范围并分开标注裁剪与覆盖不足，修复部分数据将首个提交日当周期起点。 | chart-buckets.test.ts 增补稀疏日期和裁剪提示断言，statistics-page.test.ts 覆盖日指标。 |
| Q136 | MetricStrip.vue 补充有效提交、项目名、团队、分组、标签和近三次项目同步时间，明确提示可能影响。使用项目时间与配置变化类别，不再读取原始日志消息。 | 代码复核口径字段、时区和隐私边界。历史变化不推断确定因果。 |
| Q137 | report-engine/index.ts 对照人员、范围、规则、项目及每日数据指纹，reports.route.ts 校验继承范围并保留历史。 | report.test.ts 增加规则变化后拒绝旧日报复用并保留人工说明的断言。 |
| Q138 | tasks/plan.ts 在项目与邮箱外新增私人工作记录授权范围检查，越界只生成本地报告。启停及编辑计划不能扩大原授权，扩权须重新授权。Slack 需要人工审核。 | statistics-page.test.ts 加入从关注范围变为个人后不得自动增加记录授权。report.test.ts 使用模拟 Slack。 |
| Q139 | database/backups.ts、migrations.ts 备份完整性校验与回滚。主动恢复现在也取消主备模型选择，保留模型配置和本地自动备份，关闭自动化与外发。 | migration.test.ts 增加恢复后配置断言，备份与恢复仅使用临时库。未模拟物理设备故障。 |
| Q140 | NotificationList、ReportPlans 和 RunningTasks 将同类提醒分组计数，点击定位具体异常计划或执行项。状态更新后移除解决项。CoverageNotice 就地提示，平台启动恢复独立处理。 | feedback-review.spec.ts 从执行记录反复定位不同计划；client-polish.spec.ts 验证重复定位异常项目。原生启动恢复沿用此前隔离异常库测试。 |
| Q141 | 三条开发线并行检查人员与报告、统计与交互、项目与规则，再做独立数据与界面审查。 | 本表逐项对应，统一验收见下文。 |

## 统一审查与验收

三组并行复核后，另做数据权限和界面交互两轮交叉审查。修复了重新启用计划扩大 AI 授权、上周期明细超出同一时刻、返回丢失检索页码和同范围刷新闪空等问题。Windows 任务栏复测发现指针移走会影响定位，改为使用触发时的图标位置后复测通过。

| 验收项 | 结果 |
| --- | --- |
| pnpm typecheck、pnpm lint | 通过。修正新增用例文件尾空行后重跑 lint 通过。 |
| pnpm test | 31 个文件，129 项通过。 |
| pnpm build、pnpm e2e | 构建成功，50 项端到端测试通过。 |
| pnpm desktop、node scripts/smoke.mjs | Windows x64 未签名预览包通过。覆盖窗口复用、IPC 防护、快速记录、托盘导航及文档导出。 |

清单覆盖 13 项原反馈及 42 条需求。自动化和源码检查的范围见各行。Windows 单屏托盘使用系统自动化触发，未做物理鼠标逐帧录像、实体多屏混合缩放、macOS 或真实模型及 Slack 外发验证。
