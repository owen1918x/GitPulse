import { expect, test } from '@playwright/test';

test('分类键盘导航与隐私入口保留授权上下文', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  await page.goto('/settings');
  await button('基础设置').press('ArrowDown');
  await expect(button('统计规则')).toBeFocused();
  await expect(button('基础设置')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.locator('.settings a[href^="/ai"]').click();
  await expect(button('输入与授权')).toHaveAttribute('aria-pressed', 'true');
  await button('输入与授权').press('ArrowRight');
  await expect(button('提示词')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('编辑提示词', { exact: true })).toBeVisible();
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
  await page.getByRole('button', { name: '写作偏好', exact: true }).click();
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
  await page.goto('/ai?tab=输入与授权');
  await page.getByLabel('每次提交最多发送的差异字符数').fill('99');
  await expect(page.getByRole('button', { name: '保存规则' })).toBeDisabled();
  await page.getByRole('combobox', { name: '输入范围' }).click();
  await page.getByRole('option', { name: /^标准/ }).click();
  await page.getByRole('button', { name: '保存规则' }).click();
  await expect.poll(() => saved).toMatchObject({ aiMode: '标准', maxDiff: 4000 });
  await page.getByRole('button', { name: '模型服务', exact: true }).click();
  for (const name of ['报告生成', '提示词与风格', '授权备用报告服务']) {
    await page.getByRole('combobox', { name, exact: true }).click();
    await expect(page.getByRole('option', { name: /Cursor/ })).toBeDisabled();
    await page.keyboard.press('Escape');
  }
});

test('插入提示词变量替换选区并恢复编辑焦点', async ({ page }) => {
  await page.goto('/ai?tab=提示词');
  const draft = page.getByLabel('编辑提示词', { exact: true });
  await draft.fill('由谁完成');
  await draft.evaluate(el => (el as HTMLTextAreaElement).setSelectionRange(1, 2));
  await page.getByRole('button', { name: '插入变量' }).click();
  await page.getByRole('button', { name: /^作者/ }).click();
  await expect(draft).toHaveValue('由{{author}}完成');
  await expect(draft).toBeFocused();
  await page.keyboard.type('1');
  await expect(draft).toHaveValue('由{{author}}1完成');
});
