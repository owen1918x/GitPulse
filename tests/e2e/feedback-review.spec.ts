import { expect, test } from '@playwright/test';

test('通知直接展开对应的异常计划，切换标签后仍可再次定位', async ({ page }) => {
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    const plans = ['开发组', '设计组'].map((name, index) => ({
      id: `7327e7cc-d877-4c12-823a-75087e1c47b${index}`,
      name,
      enabled: false,
      weekdays: true,
      time: '18:30',
      people: [],
      ids: [],
      group: '',
      team: '',
      tag: '',
      template: state.config.template,
      ai: false,
      issue: '团队已移除',
    }));
    await route.fulfill({ response, json: { ...state, config: { ...state.config, onboard: true, plans } } });
  });
  await page.goto('/tasks');
  for (const name of ['设计组', '开发组', '开发组']) {
    await page.getByRole('button', { name: /^执行记录/ }).click();
    await page.getByTitle('通知', { exact: true }).click();
    await page.locator('.notifications a').filter({ hasText: name }).click();
    await expect(page.getByLabel('计划名称')).toHaveValue(name);
    await expect(page.locator('.plans .title[aria-expanded=true]')).toBeInViewport();
  }
});

test('侧栏切换保留导航图标位置及自定义宽度，浅深色均无水平滚动', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('gp-sidebar-width', '262'));
  await page.goto('/analytics');
  const sidebar = page.locator('.sidebar');
  const icon = sidebar.locator('a[href="/analytics"] svg');
  await expect(sidebar).toHaveCSS('width', '262px');
  const initial = await icon.boundingBox();
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme });
    await page.getByTitle('切换导航栏').click();
    await expect(sidebar).toHaveCSS('width', '66px');
    expect(await icon.boundingBox()).toEqual(initial);
    await page.getByTitle('展开导航栏').click();
    await expect(sidebar).toHaveCSS('width', '262px');
    expect(await icon.boundingBox()).toEqual(initial);
    expect(await page.evaluate(() => document.body.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  }
});

test('常用筛选支持保存、改名、更新、跨重载默认和删除', async ({ page }) => {
  await page.setViewportSize({ width: 1540, height: 850 });
  await page.goto('/analytics');
  const dialog = page.getByRole('dialog', { name: '筛选与对比' });
  const click = (name: string) => dialog.getByRole('button', { name, exact: true }).click();
  const manage = async () => {
    await page.getByRole('button', { name: '筛选', exact: true }).click();
    await dialog.getByRole('button', { name: /^常用筛选/ }).click();
  };
  const period = (name: string) => page.getByRole('button', { name, exact: true });
  await period('14 天').click();
  await manage();
  await dialog.getByPlaceholder('筛选名称').fill('两周');
  await click('保存常用筛选');
  await click('设为分析默认');
  await click('编辑');
  await dialog.getByPlaceholder('筛选名称').fill('例会');
  await click('重命名');
  await click('例会');
  await period('90 天').click();
  await page.reload();
  await expect(period('14 天')).toHaveAttribute('aria-pressed', 'true');
  await period('7 天').click();
  await manage();
  await click('编辑');
  await click('用当前条件更新');
  await click('例会');
  await period('30 天').click();
  await page.getByRole('button', { name: '重置', exact: true }).click();
  await expect(period('7 天')).toHaveAttribute('aria-pressed', 'true');
  await manage();
  await click('删除');
  await expect(dialog.getByRole('button', { name: '例会' })).toHaveCount(0);
  await click('返回筛选条件');
  await expect(dialog.getByRole('button', { name: /^常用筛选/ })).toContainText('0');
});

test('托盘同范围刷新失败保留上次结果，切换范围后不显示旧数据', async ({ page }) => {
  let failed = false;
  let scope = 'all';
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    state.config.defaultScope = scope;
    await route.fulfill({ response, json: state });
  });
  await page.route('**/api/stats', async (route) => {
    if (failed)
      return route.fulfill({ status: 503, json: { message: '离线' } });
    const response = await route.fetch();
    const stats = await response.json();
    stats.status = '完整';
    stats.metrics.count = 17;
    await route.fulfill({ response, json: stats });
  });
  await page.goto('/?panel=tray');
  const count = page.locator('.tray-panel .numbers strong');
  await expect(count).toHaveText('17');
  await expect(page.locator('.floating-panel')).toHaveCSS('animation-name', 'none');
  async function refresh() {
    const requested = page.waitForResponse('**/api/stats');
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));
    await requested;
  }
  failed = true;
  await refresh();
  await expect(page.getByText('刷新失败 · 上次结果')).toBeVisible();
  await expect(count).toHaveText('17');
  scope = 'following';
  await refresh();
  await expect(count).toHaveCount(0);
});
