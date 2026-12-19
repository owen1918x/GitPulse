import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

function project(id: string, name: string) {
  return { id, name, path: `D:/fixture/${id}`, branch: 'main', latest: '', remote: '', common: '', refs: [], selected: [], enabled: true, sync: false, ai: false, deep: false, group: '', tags: '', color: '#0a9a79', description: '', ignore: '', link: '', last: 0, error: '', start: 0, signature: '' };
}
const projects = [project('app', '客户端'), { ...project('h5', 'H5'), remote: 'github.com/acme/h5' }, { ...project('h5-copy', 'H5 副本'), remote: 'github.com/acme/h5' }];
function commit(pid: string, hash: string, minute: number) {
  return {
    pid,
    source: pid,
    hash: hash.padEnd(40, '0'),
    subject: `${pid} 提交 ${hash}`,
    person: '示例',
    ts: Date.parse(`2026-01-07T02:${String(minute).padStart(2, '0')}:00Z`) / 1000,
    date: '2026-01-07',
    add: 2,
    del: 1,
    reason: '',
    files: [],
  };
}
const rows = [
  commit('h5', 's1', 59),
  commit('h5-copy', 's1', 59),
  ...Array.from({ length: 13 }, (_, i) => commit('app', `a${i}`, 50 - i)),
  commit('h5', 'b2', 30),
];

async function mockState(page: Page) {
  await page.clock.install({ time: new Date('2026-01-07T12:00:00Z') });
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    state.config.zone = 'Asia/Shanghai';
    state.projects = projects;
    await route.fulfill({ response, json: state });
  });
}

test('从热力图进入某天时按项目分组，合并未关联副本的相同提交', async ({ page }) => {
  const requests: { from: string, limit: number }[] = [];
  await mockState(page);
  await page.route('**/api/stats', async (route) => {
    const body = route.request().postDataJSON();
    const response = await route.fetch();
    const stats = await response.json();
    stats.status = '完整';
    stats.daily = { '2026-01-07': 48 };
    stats.dailyMetrics = { '2026-01-07': { count: 16, add: 32, del: 16, active: 3 } };
    if (!body.summary) {
      const day = body.filter.from === '2026-01-07' && body.filter.to === '2026-01-07';
      if (body.filter.from === body.filter.to)
        requests.push({ from: body.filter.from, limit: body.limit });
      stats.rows = day ? rows : [];
      stats.total = stats.rows.length;
      if (day)
        stats.metrics = { ...stats.metrics, count: 16, add: 32, del: 16, active: 3 };
    }
    await route.fulfill({ response, json: stats });
  });
  await page.goto('/analytics');
  await page.locator('.heat button.level4').click();

  const switcher = page.getByRole('group', { name: '按项目查看' });
  await expect(switcher.getByRole('button')).toHaveText(['全部15', '客户端13', 'H52']);
  await expect(page.locator('.group-head strong')).toHaveText(['客户端', 'H5']);
  await expect(page.locator('.commit')).toHaveCount(12);
  await page.getByRole('button', { name: '展开 客户端 其余 3 条' }).click();
  await expect(page.locator('.commit')).toHaveCount(15);
  await expect(page.locator('.commit').nth(10)).toBeFocused();
  await expect(page.locator('.commit').filter({ hasText: 's1' })).toContainText('也在 H5 副本');
  const summary = page.locator('.detail-page .range');
  await expect(summary).toContainText('范围：全部人员 · 全部项目');
  await expect(summary).toContainText('有效提交 16 次');
  await expect(summary.locator('.repeated')).toHaveText(/含 1 条重复提交/);
  await expect(summary.locator('.repeated')).toHaveAttribute('title', /H5 与 H5 副本 包含相同提交/);
  await summary.getByRole('button', { name: '设置项目关系' }).click();
  const relations = page.getByRole('group', { name: 'H5 与 H5 副本 的关系' });
  await expect(relations.getByRole('link', { name: /同一仓库的副本/ })).toHaveAttribute('href', /id=h5-copy&link=h5/);
  await expect(relations.getByRole('link', { name: /H5 副本 基于 H5 二次开发/ })).toHaveAttribute('href', /id=h5-copy&upstream=h5/);
  await expect(relations.getByRole('link', { name: /^H5 基于 H5 副本 二次开发/ })).toHaveAttribute('href', /id=h5&upstream=h5-copy/);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: /^提交明细/ })).toHaveCount(1);
  await expect(page.getByRole('navigation', { name: '提交分页' })).toHaveCount(0);
  expect(requests).toEqual([{ from: '2026-01-07', limit: 500 }]);

  await switcher.getByRole('button', { name: /^H5/ }).click();
  await expect(page.locator('.group-head strong')).toHaveText(['H5']);
  await expect(page.locator('.commit')).toHaveCount(2);
  await page.getByRole('combobox', { name: '明细排序与筛选' }).click();
  await page.getByRole('option', { name: '按提交时间' }).click();
  await expect(page.locator('.group-head')).toHaveCount(0);
  await expect(page.locator('.commit')).toHaveCount(2);

  const date = page.locator('.day-nav');
  await page.locator('.commit').first().focus();
  await page.keyboard.press('ArrowLeft');
  await expect(date).toContainText('2026-01-06');
  await page.keyboard.press('ArrowLeft');
  await expect(date).toContainText('2026-01-05');
  const next = page.getByRole('button', { name: '后一天' });
  await next.click();
  await expect(date).toContainText('2026-01-06');
  await expect(next).toBeFocused();
  await next.click();
  await expect(date).toContainText('2026-01-07');
  await expect(next).toBeDisabled();
  await expect(page.locator('.commits')).toBeFocused();
  await expect(page.locator('.commit')).toHaveCount(2);
  await expect(switcher.getByRole('button', { name: /^H5/ })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: '返回统计分析' }).click();
  await expect(page.locator('.detail-page')).toHaveCount(0);
  await expect(page.locator('.heat button.level4')).toBeVisible();
});

test('统计分析页提示疑似副本，确认保持独立后不再提示', async ({ page, request }) => {
  const headers = { 'x-gitpulse': '1' };
  const initial = await (await request.post('/api/state', { data: {}, headers })).json();
  await mockState(page);
  await page.route('**/api/stats', async (route) => {
    const response = await route.fetch();
    const stats = await response.json();
    const zero = { count: 0, add: 0, del: 0, raw: 0, active: 0, files: 0, touches: 0 };
    stats.projects = Object.fromEntries(projects.map(p => [p.id, zero]));
    await route.fulfill({ response, json: stats });
  });
  try {
    await page.goto('/analytics');
    const notice = page.getByRole('button', { name: /2 个项目可能重复统计/ });
    await notice.click();
    const sheet = page.getByRole('dialog', { name: /可能重复统计/ });
    await expect(sheet).toContainText('远程地址相同');
    await expect(sheet.getByRole('link', { name: /同一仓库的副本/ })).toHaveAttribute('href', /\/projects\?id=.+&link=.+/);
    await expect(sheet.getByRole('link', { name: /二次开发/ })).toHaveCount(2);
    await sheet.getByRole('button', { name: /各自独立/ }).click();
    await expect(notice).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { name: '统计分析' })).toBeVisible();
    await expect(page.getByRole('button', { name: /可能重复统计/ })).toHaveCount(0);
  }
  finally {
    await request.post('/api/config', { data: initial.config, headers });
  }
});

test('关联为副本的链接预填合法的主项目，不合法时只打开设置', async ({ page }) => {
  await mockState(page);
  const linked = page.getByRole('combobox', { name: '关联主项目' });
  await page.route('**/api/projects/own-commits', route => route.fulfill({ json: { own: 3, total: 5 } }));
  await page.goto('/projects?id=h5-copy&link=h5');
  await expect(page.getByRole('dialog', { name: '项目设置' })).toBeVisible();
  await expect(linked).toContainText('H5');
  await expect(page).not.toHaveURL(/link=/);
  const warning = page.getByRole('status').filter({ hasText: '有 3 条提交不在 H5 中' });
  await expect(warning).toContainText('它不能再在报告和统计中单独选择');
  await warning.getByRole('button', { name: '改为把 H5 设为上游项目' }).click();
  await expect(linked).toContainText('独立统计');
  await expect(page.getByRole('combobox', { name: '上游项目' })).toContainText('H5');
  await expect(warning).toHaveCount(0);
  await page.getByRole('button', { name: '取消' }).click();
  await page.goto('/projects?id=h5-copy&link=h5-copy');
  await expect(page.getByRole('dialog', { name: '项目设置' })).toBeVisible();
  await expect(linked).toContainText('独立统计');
  await page.getByRole('button', { name: '取消' }).click();
  await page.goto('/projects?id=h5-copy&upstream=h5');
  await expect(page.getByRole('combobox', { name: '上游项目' })).toContainText('H5');
  await expect(linked).toContainText('独立统计');
  await expect(page).not.toHaveURL(/upstream=/);
});
