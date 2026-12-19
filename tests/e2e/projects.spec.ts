import { expect, test } from '@playwright/test';
import { projectSchema } from '../../packages/shared/index';

test('项目管理只处理可见勾选项，停用项目不进入同步队列', async ({ page }) => {
  const projects = ['Alpha', 'Beta', 'Delta', 'Copy'].map(id => projectSchema.parse({
    id,
    name: id,
    path: `/sample/${id}`,
    branch: 'main',
    latest: '',
    remote: '',
    common: '',
    refs: ['main'],
    enabled: id !== 'Beta',
    link: id === 'Copy' ? 'Delta' : '',
    error: id === 'Delta' ? '无法访问工作目录' : '',
  }));
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    await route.fulfill({ response, json: { ...state, projects, config: { ...state.config, onboard: true } } });
  });
  const queued: unknown[] = [];
  const saved: unknown[] = [];
  await page.route('**/api/sync', async (route) => {
    queued.push(route.request().postDataJSON());
    await route.fulfill({ json: {} });
  });
  await page.route('**/api/projects', async (route) => {
    saved.push(route.request().postDataJSON());
    await route.fulfill({ json: {} });
  });
  await page.addInitScript(() => {
    const NativeSource = window.EventSource;
    window.EventSource = class extends NativeSource {
      constructor(url: string | URL) {
        super(url);
        window.addEventListener('finish-task', () => {
          this.dispatchEvent(new MessageEvent('message', { data: '[{"id":"completed"}]' }));
          this.dispatchEvent(new MessageEvent('message', { data: '[]' }));
        });
      }
    };
  });
  let resume: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    resume = resolve;
  });
  let hold = false;
  await page.route('**/api/stats', async (route) => {
    const body = route.request().postDataJSON();
    if (!body.summary || body.filter.ids.length)
      return route.continue();
    if (hold)
      await gate;
    await route.fulfill({ json: { status: '完整', warnings: [], projects: { Alpha: { count: 1 } } } });
  });
  await page.goto('/projects');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const rows = page.locator('.repo article .project');
  await rows.first().press('ArrowDown');
  await expect(rows.nth(1)).toBeFocused();
  await rows.nth(1).press('Enter');
  await expect(page.locator('.inspector h2')).toHaveText('Beta');
  await expect(page.locator('.inspector').getByRole('button', { name: '同步', exact: true })).toBeDisabled();
  await button('批量管理').press('Enter');
  const all = page.getByRole('checkbox', { name: '全选当前结果' });
  await expect(all).toBeFocused();
  await button('退出批量').press('Enter');
  await expect(button('批量管理')).toBeFocused();
  await button('今日活跃').click();
  await expect(rows).toHaveCount(1);
  await button('批量管理').click();
  await all.check();
  await button('设置分组').click();
  hold = true;
  await page.evaluate(() => window.dispatchEvent(new Event('finish-task')));
  const input = page.getByPlaceholder('输入新分组或选择已有分组');
  await expect(input).toBeDisabled();
  await expect(page.getByRole('dialog')).toContainText('Alpha');
  resume();
  await expect(input).toBeEnabled();
  await expect(page.getByRole('dialog')).toContainText('Alpha');
  await button('取消').click();
  await button('全部项目').click();
  await all.click();
  await expect(all).toBeChecked();
  const search = page.getByRole('searchbox', { name: /搜索项目名称/ });
  await search.fill('Beta');
  const sync = page.getByRole('button', { name: /^同步所选/ });
  await expect(sync).toBeDisabled();
  await search.clear();
  await expect(all).toHaveAttribute('aria-checked', 'mixed');
  await page.getByRole('checkbox', { name: '选择 Alpha' }).check();
  await sync.click();
  await expect(button('批量管理')).toBeVisible();
  expect(queued).toEqual([{ ids: ['Alpha'], rebuild: false }]);
  await page.getByRole('button', { name: /^同步异常/ }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.locator('.inspector')).toContainText('无法访问工作目录');
  await button('批量管理').click();
  await all.check();
  await button('全部项目').click();
  await page.getByRole('checkbox', { name: '选择 Copy' }).check();
  await button('设置分组').click();
  await expect(page.getByRole('dialog')).toContainText('已跳过 1 个关联副本');
  await page.getByPlaceholder('输入新分组或选择已有分组').fill('客户端');
  await button('保存分组').click();
  await expect(button('批量管理')).toBeVisible();
  expect(saved).toEqual([[{ ...projects[2], group: '客户端' }]]);
});

test('短窗口置顶项目可以独立滚动，排除规则可按位置定位', async ({ page }) => {
  const projects = Array.from({ length: 8 }, (_, index) => projectSchema.parse({
    id: String(index),
    name: `Project ${index}`,
    path: `/sample/${index}`,
    branch: 'main',
    latest: '',
    remote: '',
    common: '',
    refs: [],
    pinned: index + 1,
  }));
  const rules = Array.from({ length: 15 }, (_, i) => ({ name: `规则 ${i}`, enabled: true, field: '提交信息', match: '包含', pattern: 'test', projects: [] }));
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    await route.fulfill({ response, json: { ...state, projects, config: { ...state.config, onboard: true, rules } } });
  });
  await page.setViewportSize({ width: 1260, height: 610 });
  await page.goto('/settings?tab=统计规则&rule=12');
  await expect(page.locator('#rule-12')).toBeFocused();
  await expect(page.locator('#rule-12')).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const pinned = page.locator('.pinned');
  await expect(pinned.getByText('Project 0', { exact: true })).toBeVisible();
  expect(await pinned.evaluate(el => el.scrollHeight > el.clientHeight)).toBe(true);
  const settings = page.getByRole('button', { name: '系统设置', exact: true });
  const y = await settings.evaluate(el => el.getBoundingClientRect().y);
  await pinned.evaluate(el => el.scrollTop = el.scrollHeight);
  await expect(pinned.getByText('Project 7', { exact: true })).toBeInViewport();
  expect(await settings.evaluate(el => el.getBoundingClientRect().y)).toBe(y);

  await settings.click();
  await page.getByRole('button', { name: '统计规则', exact: true }).click();
  await expect(page.locator('#rule-12')).toBeAttached();
  await expect(page.locator('#rule-12')).not.toBeFocused();
});
