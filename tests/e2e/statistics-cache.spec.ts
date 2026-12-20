import { expect, test } from '@playwright/test';

test('工作台与分析页共用短期统计，比较时刻和工作区变更仍重新读取', async ({ page }) => {
  const requests = { detail: 0, compare: 0, week: 0, heat: 0 };
  let finishRefresh!: () => void;
  const pending = new Promise<void>((resolve) => {
    finishRefresh = resolve;
  });
  await page.clock.install({ time: new Date('2026-01-07T12:00:00Z') });
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    state.config.zone = 'Asia/Shanghai';
    state.projects = [{ id: 'fixture', name: '示例项目', enabled: true, tags: '' }];
    await route.fulfill({ response, json: state });
  });
  await page.route('**/api/stats', async (route) => {
    const body = route.request().postDataJSON();
    if (body.sameProgress)
      requests.compare++;
    else if (body.summary)
      requests.heat++;
    else if (body.limit === 1)
      requests.week++;
    else
      requests.detail++;
    if (!body.summary && body.limit === 50 && requests.detail === 2)
      await pending;
    const response = await route.fetch();
    const stats = await response.json();
    stats.status = '完整';
    stats.daily = { '2026-01-07': 1 };
    stats.dailyMetrics = { '2026-01-07': { count: 1, add: 1, del: 0, active: 1 } };
    if (!body.summary && body.limit !== 1) {
      stats.total = body.search === '分页' ? 651 : 1;
      stats.rows = [{
        pid: 'fixture',
        hash: 'a'.repeat(40),
        subject: `提交 ${requests.detail}`,
        person: '示例',
        ts: Date.parse('2026-01-07T00:12:00Z') / 1000,
        date: '2026-01-07',
        add: 1,
        del: 0,
        files: [],
      }];
    }
    await route.fulfill({ response, json: stats });
  });

  // 统计默认近 30 天。将此用例的分析周期设为今日，验证相同查询的缓存共用。
  await page.addInitScript(() => {
    localStorage.setItem('gp-analysis-filter-v1', JSON.stringify({
      period: '今日',
      compare: [],
      filter: { from: '2026-01-07', to: '2026-01-07', people: [], ids: [], team: '', group: '', tag: '' },
    }));
  });
  await page.goto('/');
  await expect(page.locator('.entry time')).toHaveText('08:12');
  await expect(page.locator('.home .line .removed')).toHaveText('0');
  await expect(page.locator('.home .line .added')).toHaveText('+1');
  await expect(page.locator('.summary .week button')).toHaveCount(7);
  const first = await page.locator('.home .entry').elementHandle();
  for (let i = 1; i <= 2; i++) {
    await page.locator('a[href="/analytics"]').first().click();
    await expect(page.locator('.commit time')).toHaveText('01-07 08:12');
    await expect(page.locator('.heat .level4')).toHaveCount(1);
    await expect.poll(() => requests.compare).toBe(i);
    await page.locator('a[href="/"]').first().click();
    await expect(page.locator('.entry')).toContainText('提交 1');
  }
  expect(await first?.evaluate(node => node.isConnected)).toBe(true);
  expect(requests).toEqual({ detail: 1, compare: 2, heat: 1, week: 1 });
  await page.evaluate(() => {
    const channel = new BroadcastChannel('gitpulse-workspace');
    channel.postMessage('note');
    channel.close();
  });
  try {
    await expect.poll(() => requests.detail).toBe(2);
    await expect(page.locator('.entry')).toContainText('提交 1');
  }
  finally {
    finishRefresh();
  }
  await expect(page.locator('.entry')).toContainText('提交 2');
  await page.locator('a[href="/analytics"]').first().click();
  await expect(page.locator('.commits h2')).toContainText('最近提交');
  await expect(page.getByPlaceholder('搜索提交、作者、文件')).toHaveCount(0);
  await page.getByRole('button', { name: '查看全部提交' }).click();
  const search = page.getByPlaceholder('搜索提交、作者、文件');
  await search.fill('临时搜索');
  await page.locator('a[href="/"]').first().click();
  await expect(page.locator('.entry')).toBeVisible();
  expect(await first?.evaluate(node => node.isConnected)).toBe(false);
  await page.locator('a[href="/analytics"]').first().click();
  await page.getByRole('button', { name: '查看全部提交' }).click();
  await expect(search).toHaveValue('');
  await search.fill('分页');
  await expect(page.locator('.commits')).toContainText('1 – 1 / 651');
  await page.getByRole('button', { name: '下一页' }).press('Enter');
  await expect(page.locator('.commits')).toContainText('501 – 501 / 651');
  await page.getByRole('button', { name: '返回统计分析' }).click();
  const prior = page.waitForRequest(r => r.url().endsWith('/api/stats') && !r.postDataJSON().summary && r.postDataJSON().filter.to === '2026-01-06');
  await page.getByRole('button', { name: '查看 2026-01-06 的对比提交' }).click();
  expect((await prior).postDataJSON()).toMatchObject({ sameProgress: true, search: '', offset: 0 });
  await page.getByRole('button', { name: '返回统计分析' }).click();
  await expect(page.locator('.commits h2')).toContainText('最近提交');
});
