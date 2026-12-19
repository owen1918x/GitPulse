import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { projectSchema } from '../../packages/shared/index';

async function seed(page: Page) {
  const projects = ['Alpha', 'Beta'].map(id => projectSchema.parse({
    id,
    name: id,
    path: `/sample/${id}`,
    branch: 'main',
    latest: '',
    common: '',
    remote: '',
    refs: [],
    enabled: true,
    error: '同步失败',
  }));
  const reports = ['一号日报', '二号日报'].map(title => ({
    id: title,
    series: title,
    version: 1,
    title,
    body: `# ${title}`,
    manual: '',
    filter: { from: '2026-12-18', to: '2026-12-18', ids: [], people: [], team: '', group: '', tag: '' },
    status: '完整',
    time: Date.now(),
    state: '草稿',
    delivery: '待审核',
    target: '',
    metrics: { count: 1, active: 1 },
    refs: [],
    warnings: [],
    rules: '{}',
    kind: '日报',
  }));
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    await route.fulfill({ response, json: { ...state, config: { ...state.config, onboard: true }, projects, reports } });
  });
}

test('重复打开项目通知可重新定位，切换报告前保护编辑内容', async ({ page }) => {
  await seed(page);
  await page.goto('/projects');
  async function notice(text: string) {
    await page.getByTitle('通知', { exact: true }).click();
    await page.locator('.notifications a').filter({ hasText: text }).click();
  }
  const project = (name: string) => page.getByRole('article').getByRole('button', { name });
  await notice('Alpha');
  await expect(project('Alpha')).toHaveAttribute('aria-pressed', 'true');
  await project('Beta').click();
  await expect(project('Beta')).toHaveAttribute('aria-pressed', 'true');
  await notice('Alpha');
  await expect(project('Alpha')).toHaveAttribute('aria-pressed', 'true');
  await notice('二号日报');
  await expect(page.locator('.reports article')).toContainText('二号日报');
  await page.getByRole('button', { name: '编辑', exact: true }).click();
  await page.locator('#report-body').fill('尚未保存的编辑');
  await notice('一号日报');
  await page.getByRole('alertdialog').getByRole('button', { name: '取消' }).click();
  await expect(page.locator('#report-body')).toHaveValue('尚未保存的编辑');
});

test('启动重试、窄屏导航、快捷新建与托盘日报', async ({ page }) => {
  await seed(page);
  await page.route('**/api/state', route => route.fulfill({ status: 503, json: { message: '服务尚未启动' } }), { times: 1 });
  await page.setViewportSize({ width: 700, height: 750 });
  await page.goto('/notes');
  await page.locator('.connection').getByRole('button', { name: '重试' }).click();
  await page.getByTitle('展开导航栏').press('Enter');
  await expect(page.locator('nav a[href="/notes"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.locator('.nav-trigger')).toBeFocused();
  async function command(text: string) {
    await page.keyboard.press('Control+k');
    const input = page.getByRole('combobox', { name: '搜索页面与操作' });
    await input.fill(text);
    await input.press('Enter');
  }
  await command('新建工作记录');
  await expect(page.getByLabel('记录内容')).toBeFocused();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.locator('.journal .heading')).toBeFocused();
  await command('托盘');
  await page.locator('.tray-panel').getByRole('button', { name: '生成日报' }).click();
  await expect(page.getByRole('heading', { name: '生成工作报告' })).toBeVisible();
  await expect(page.getByRole('combobox', { name: '周期', exact: true })).toContainText('日报');
});

test('部分统计中的缺失日期不显示为零，暂停不完整的比较', async ({ page }) => {
  await seed(page);
  await page.route('**/api/stats', async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    await route.fulfill({ response, json: { ...data, status: '部分完整', warnings: ['索引范围不足'], daily: {} } });
  });
  await page.goto('/analytics');
  await expect(page.locator('.heat .unknown').first()).toHaveAttribute('title', /数据未知/);
  await expect(page.locator('.metrics .metric small span').first()).toHaveText('—');
  await expect(page.getByText('统计范围不完整，暂不对比')).toBeVisible();
});
