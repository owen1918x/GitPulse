import { expect, test } from '@playwright/test';

test('分类键盘导航与隐私入口保留授权上下文', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/settings');
  await button('基础设置').press('ArrowDown');
  await expect(button('统计规则')).toBeFocused();
  await expect(button('基础设置')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.getByRole('link', { name: /管理 AI/ }).click();
  await expect(button('数据与隐私')).toHaveAttribute('aria-pressed', 'true');
  await button('数据与隐私').press('ArrowRight');
  await expect(button('调用记录')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'AI 调用记录' })).toBeVisible();
  await expect(page).toHaveURL(/tab=%E8%B0%83%E7%94%A8%E8%AE%B0%E5%BD%95|tab=调用记录/);
});

test('AI 缺少项目授权时状态栏提示需处理并直达授权', async ({ page }) => {
  const service = { id: '05f69463-f820-4498-879e-bbaaacc10582', name: '本地模型', kind: 'API', url: 'http://127.0.0.1:9/v1', model: 'm', effort: '', temperature: 0.3, limit: 4096, timeout: 120 };
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    const projects = [{ id: 'p1', name: '订单服务', enabled: true, ai: false, deep: false, tags: '' }];
    await route.fulfill({ response, json: { ...state, projects, config: { ...state.config, providers: [service], provider: service.id, onboard: true } } });
  });
  await page.goto('/notes');
  const status = page.locator('.sidebar-status-capsule').getByRole('link', { name: 'AI 需处理' });
  await status.click();
  await expect(page.getByRole('button', { name: '数据与隐私', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('还差 1 步就能用 AI 生成报告')).toBeVisible();
  await expect(page.getByRole('switch', { name: '允许 AI 分析「订单服务」' })).not.toBeChecked();
});

test('新增模型服务时可以取消切换并保留未保存的输入', async ({ page }) => {
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    await route.fulfill({ response, json: { ...state, config: { ...state.config, providers: [], provider: '', onboard: true } } });
  });
  await page.goto('/ai');
  await page.getByRole('button', { name: /兼容 API/ }).click();
  const input = page.locator('.ai input[type=password]');
  await input.fill('sample-only');
  await page.getByRole('button', { name: '添加服务', exact: true }).click();
  await page.getByRole('button', { name: /^Codex/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '取消' }).click();
  await expect(input).toHaveValue('sample-only');
  await page.getByRole('button', { name: '调用记录', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(input).toHaveValue('sample-only');
});

test('定时计划编辑中可检索历史异常，重试仅包含启用且失败的项目', async ({ page }) => {
  let request: unknown;
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    const logs = ['计划正常完成', 'Gateway 同步失败', '账单同步失败'].map(message => ({ message, time: Date.now(), type: '同步' }));
    const projects = ['Gateway', '账单', '工作台'].map((name, i) => ({ id: String(i), name, enabled: i !== 1, error: i === 2 ? '' : '同步失败', tags: '' }));
    await route.fulfill({ response, json: { ...state, logs, projects, config: { ...state.config, onboard: true, auto: false } } });
  });
  await page.route('**/api/sync', async (route) => {
    request = route.request().postDataJSON();
    await route.fulfill({ json: {} });
  });
  await page.goto('/tasks');
  const daily = page.getByRole('switch', { name: '每天自动生成本地日报' });
  await daily.click();
  await page.getByRole('button', { name: '定时任务', exact: true }).press('End');
  await page.keyboard.press('Enter');
  const table = page.locator('.settings tbody');
  await expect(table).not.toContainText('计划正常完成');
  const search = page.getByPlaceholder('搜索最近 250 条日志');
  await search.fill('  gateway ');
  await expect(table).toContainText('Gateway');
  await expect(table).not.toContainText('账单');
  await search.press('Escape');
  await expect(table).toContainText('账单');
  await page.getByRole('button', { name: '重试失败项目' }).click();
  await expect.poll(() => request).toEqual({ rebuild: false, ids: ['0'] });
  await page.getByRole('button', { name: '定时任务', exact: true }).click();
  await expect(daily).toBeChecked();
  await page.getByRole('button', { name: '撤销更改' }).click();
  await expect(daily).not.toBeChecked();
});

test('缩小输入范围时隐藏的无效长度不阻塞保存，停用服务不能分配给任务', async ({ page }) => {
  let saved: unknown;
  const cursor = {
    id: '05f69463-f820-4498-879e-bbaaacc10581',
    name: 'Cursor',
    kind: 'Cursor',
    url: '',
    model: '',
    effort: '',
    temperature: 0.3,
    limit: 4096,
    timeout: 120,
  };
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    await route.fulfill({ response, json: { ...state, config: { ...state.config, providers: [cursor], provider: '', onboard: true, aiMode: '深度', maxDiff: 4000 } } });
  });
  await page.route('**/api/config', async (route) => {
    saved = route.request().postDataJSON();
    await route.fulfill({ json: {} });
  });
  await page.goto('/ai?tab=数据与隐私');
  await page.getByLabel('每次提交最多发送的差异字符数').fill('99');
  await expect(page.getByRole('button', { name: '保存输入范围与规则' })).toBeDisabled();
  await page.getByRole('combobox', { name: '输入范围' }).click();
  await page.getByRole('option', { name: /^标准/ }).click();
  await page.getByRole('button', { name: '保存输入范围与规则' }).click();
  await expect.poll(() => saved).toMatchObject({ aiMode: '标准', maxDiff: 4000 });
  await page.getByRole('button', { name: '模型服务', exact: true }).click();
  for (const name of ['报告生成', '模板与风格', '授权备用报告服务']) {
    await page.getByRole('combobox', { name, exact: true }).click();
    await expect(page.getByRole('option', { name: /Cursor/ })).toBeDisabled();
    await page.keyboard.press('Escape');
  }
});

test('调用记录汇总近 7 天用量，可只看失败并显示原因', async ({ page }) => {
  const base = { service: '本地模型', model: 'qwen2.5', ms: 1800 };
  const aiCalls = [
    { ...base, id: 'a', time: Date.now(), purpose: '报告生成', ok: true, tokens: 1200 },
    { ...base, id: 'b', time: Date.now() - 60000, purpose: '报告生成', ok: false, error: '服务返回 HTTP 401', report: 'r1' },
  ];
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    const reports = [{ id: 'r1', title: '工作日报 · 2026-12-19' }];
    await route.fulfill({ response, json: { ...state, aiCalls, reports, config: { ...state.config, onboard: true } } });
  });
  await page.goto('/ai?tab=调用记录');
  await expect(page.getByText('近 7 天调用 2 次')).toBeVisible();
  await expect(page.getByText('用量 1,200 tokens')).toBeVisible();
  const table = page.getByRole('table', { name: 'AI 调用记录' });
  await expect(table).toContainText('报告生成');
  await page.getByRole('group', { name: '筛选调用记录' }).getByRole('button', { name: '失败' }).click();
  await expect(table.getByRole('row')).toHaveCount(3);
  await expect(table).toContainText('服务返回 HTTP 401');
  await expect(table.getByRole('link', { name: '打开报告' })).toHaveAttribute('href', '/reports?report=r1');
});

test('插入模板变量替换选区并恢复编辑焦点', async ({ page }) => {
  await page.goto('/reports?templates=1');
  const draft = page.getByLabel('写作要求', { exact: true });
  await draft.fill('由谁完成');
  await draft.evaluate(el => (el as HTMLTextAreaElement).setSelectionRange(1, 2));
  await page.getByRole('button', { name: '插入变量' }).click();
  await page.getByRole('button', { name: /^作者/ }).click();
  await expect(draft).toHaveValue('由{{author}}完成');
  await expect(draft).toBeFocused();
  await page.keyboard.type('1');
  await expect(draft).toHaveValue('由{{author}}1完成');
});
