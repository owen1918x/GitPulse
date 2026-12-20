import { expect, test } from '@playwright/test';
import { projectSchema } from '../../packages/shared/index';

test('独立工作台多选保留勾选，取消不刷新，统计分析跨重启记忆', async ({ page }) => {
  const projects = ['alpha', 'beta', 'gamma'].map(id => projectSchema.parse({
    id,
    name: id,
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
    await route.fulfill({ response, json: { ...state, projects, config: { ...state.config, zone: 'Asia/Shanghai', onboard: true } } });
  });
  await page.goto('/');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const trigger = button('筛选项目');
  await expect(trigger).toBeVisible();
  await expect.poll(async () => Math.abs((await trigger.boundingBox())!.y - (await button('筛选人员').boundingBox())!.y)).toBeLessThan(2);
  await trigger.click();
  const search = page.getByRole('searchbox', { name: '搜索项目' });
  for (const name of ['alpha', 'beta']) {
    await search.fill(name);
    await page.getByRole('checkbox', { name }).check();
  }
  await button('应用').click();
  await expect(trigger).toContainText('已选 2 项');
  await trigger.click();
  await button('清空').click();
  await expect(button('应用')).toBeDisabled();
  await page.keyboard.press('Escape');
  await expect(trigger).toContainText('已选 2 项');
  await page.locator('a[href="/analytics"]').first().click();
  const period = page.getByRole('combobox', { name: '日期范围' });
  await expect(period).toContainText('30 天');
  await expect(button('筛选')).not.toContainText('2 个项目');
  await button('14 天').click();
  await expect(period).toContainText('14 天');
  await page.locator('a[href="/"]').first().click();
  await expect(trigger).toContainText('已选 2 项');
  await page.clock.setFixedTime(new Date('2026-03-25T12:00:00Z'));
  const request = page.waitForRequest(r => r.url().endsWith('/api/stats') && r.postDataJSON().limit === 50);
  await page.goto('/analytics');
  await expect(period).toContainText('14 天');
  expect((await request).postDataJSON().filter).toMatchObject({ from: '2026-03-12', to: '2026-03-25', ids: [] });
});

test('空关注范围和已删除集合可定位，重置恢复默认而非全部人员', async ({ page }) => {
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    await route.fulfill({ response, json: { ...state, config: { ...state.config, onboard: true, defaultScope: 'following', following: [], collections: [] } } });
  });
  await page.addInitScript(() => {
    localStorage.setItem('gp-filter-presets-v1', JSON.stringify([{ name: '已删除集合的筛选', period: '近七天', compare: [], filter: { from: '2025-01-01', to: '2025-01-07', ids: [], people: ['scope:collection:missing'], group: '', team: '', tag: '' } }]));
  });
  await page.goto('/');
  await expect(page.getByRole('button', { name: '筛选人员' })).toContainText('已关注人员');
  await expect(page.getByText('还没有可统计的已关注人员')).toBeVisible();
  await page.getByRole('button', { name: '通知', exact: true }).click();
  await page.locator('.notifications a').filter({ hasText: '已删除集合的筛选' }).click();
  await expect(page.getByText(/人员集合已删除，/)).toBeVisible();
  await page.getByRole('button', { name: '重置', exact: true }).click();
  await expect(page.getByRole('button', { name: '筛选', exact: true })).toContainText('已关注人员');
  await expect(page.getByRole('combobox', { name: '日期范围' })).toContainText('30 天');
});
test('长项目分组下拉框支持搜索和键盘确认', async ({ page }) => {
  const projects = Array.from({ length: 12 }, (_, index) => projectSchema.parse({ id: String(index), name: `项目${index}`, group: `分组${index}`, path: `/sample/${index}`, branch: 'main', latest: '', common: '', remote: '', refs: [] }));
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    await route.fulfill({ response, json: { ...state, projects, config: { ...state.config, onboard: true } } });
  });
  await page.goto('/analytics');
  await page.getByRole('button', { name: '筛选', exact: true }).click();
  const groups = page.getByRole('combobox', { name: '分组', exact: true });
  await groups.click();
  const search = page.getByRole('searchbox', { name: '搜索选项' });
  await search.fill('分 11');
  await search.press('Enter');
  await expect(groups).toContainText('分组11');
  await page.getByRole('button', { name: '应用筛选' }).click();
  await expect(page.getByRole('button', { name: '移除项目分组 分组11' })).toBeVisible();
});
