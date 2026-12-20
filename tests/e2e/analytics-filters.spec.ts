import { expect, test } from '@playwright/test';
import { projectSchema } from '../../packages/shared/index';

test('统计分析按需多选，取消保留原筛选，窄窗口可切换周期', async ({ page }) => {
  const projects = ['Alpha', 'Beta', 'Gamma'].map(id => projectSchema.parse({
    id,
    name: id,
    group: '客户端',
    tags: '客户端',
    path: `/sample/${id}`,
    branch: 'main',
    latest: '',
    common: '',
    remote: '',
    refs: [],
  }));
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    await route.fulfill({ response, json: { ...state, projects, config: { ...state.config, onboard: true, me: '' } } });
  });
  await page.goto('/analytics');
  const open = page.getByRole('button', { name: '筛选', exact: true });
  const dialog = page.getByRole('dialog', { name: '筛选与对比' });
  await page.getByRole('button', { name: '7 天', exact: true }).click();
  await open.click();
  const picker = dialog.getByRole('button', { name: '项目', exact: true });
  await picker.click();
  const search = page.getByRole('searchbox', { name: '搜索项目' });
  await search.fill('Alp');
  await page.getByRole('checkbox', { name: 'Alpha' }).check();
  await search.fill('Beta');
  await page.getByRole('checkbox', { name: 'Beta' }).check();
  await search.press('Enter');
  await expect(picker).toHaveText('已选 2 项');
  await picker.click();
  await page.getByRole('checkbox', { name: 'Gamma' }).check();
  await page.keyboard.press('Escape');
  await expect(picker).toHaveText('已选 2 项');
  await dialog.getByRole('checkbox', { name: '自定义对比' }).check();
  const query = page.waitForRequest(r => r.url().endsWith('/api/stats') && !r.postDataJSON().summary && r.postDataJSON().filter.ids.length === 2);
  await dialog.getByRole('button', { name: '应用筛选' }).click();
  expect((await query).postDataJSON().filter.ids).toEqual(['Alpha', 'Beta']);
  await expect(open).toContainText('2 个项目 · 自定义对比');
  await open.click();
  await dialog.getByRole('button', { name: '清空条件' }).click();
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(open).toContainText('2 个项目 · 自定义对比');
  await open.click();
  for (const name of ['分组', '标签']) {
    await dialog.getByRole('combobox', { name, exact: true }).click();
    await page.getByRole('option', { name: '客户端' }).click();
  }
  await dialog.getByRole('button', { name: '应用筛选' }).click();
  await page.getByRole('button', { name: '移除项目分组 客户端' }).click();
  await expect(page.getByRole('button', { name: '移除标签 客户端' })).toBeVisible();
  await expect(open).toContainText('2 个项目 · 自定义对比');
  await page.setViewportSize({ width: 1100, height: 700 });
  await expect(page.getByRole('button', { name: '7 天', exact: true })).toBeHidden();
  const period = page.getByRole('combobox', { name: '日期范围' });
  await period.click();
  await page.getByRole('option', { name: '30 天', exact: true }).click();
  await expect(period).toContainText('30 天');
  await page.setViewportSize({ width: 390, height: 700 });
  const heading = page.getByRole('heading', { name: /每日代码变更|代码变更趋势/ });
  await expect(heading).toBeVisible();
  await expect.poll(() => heading.evaluate(el => el.clientHeight < 36 && el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(open).toBeVisible();
});

test('同名项目的数据覆盖提示按项目 ID 跳转且不误报补索引', async ({ page }) => {
  await page.route('**/api/stats', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const coverageIssues = ['first', 'second'].map(projectId => ({ projectId, projectName: '仅覆盖', kind: 'source', reason: '目录不可用' }));
    await route.fulfill({ response, json: { ...data, coverageIssues, status: '部分完整' } });
  });
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    const projects = ['first', 'second'].map(id => projectSchema.parse({ id, name: '仅覆盖', path: `/tmp/${id}`, branch: 'main', latest: '', common: '', remote: '', refs: [] }));
    await route.fulfill({ response, json: { ...state, projects, config: { ...state.config, onboard: true } } });
  });
  await page.goto('/analytics');
  await page.getByRole('button', { name: '2 个项目数据不完整' }).click();
  const panel = page.getByRole('dialog', { name: '2 个项目数据不完整' });
  await expect(panel.getByRole('link')).toHaveCount(2);
  await expect(panel.getByRole('button', { name: /补充/ })).toHaveCount(0);
  // The destination requests its own statistics after the route change.
  await page.unrouteAll({ behavior: 'wait' });
  await panel.getByRole('link', { name: /second/ }).click();
  await expect(page).toHaveURL(/projects\?id=second/);
});
