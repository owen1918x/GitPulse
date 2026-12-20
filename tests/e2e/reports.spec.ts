import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('工作记录到本地日报，编辑、对比、确认并导出 Markdown', async ({ page }) => {
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const item = `确认销售流程 ${randomUUID()}`;
  const extra = `对接交付 ${randomUUID()}`;
  await page.goto('/notes?new=1');
  await page.getByRole('textbox', { name: '记录内容' }).fill(item);
  await button('保存记录').click();
  await expect(page.getByText(item, { exact: true })).toBeVisible();
  await button('时间线').click();
  await page.getByRole('searchbox', { name: '搜索记录' }).fill(item);
  await expect(page.getByText(item, { exact: true })).toBeVisible();
  await page.goto('/reports?new=1');
  await button('同步并生成').click();
  await expect(page.locator('.reports article')).toContainText(item, { timeout: 30000 });
  await button('源码').click();
  const source = page.getByRole('textbox', { name: '报告 Markdown 源码' });
  await expect(source).toHaveClass(/cm-content/);
  await expect(source).toHaveCSS('font-family', /JetBrains Mono/);
  await source.press('Control+End');
  await page.keyboard.insertText(' **临时草稿**');
  await button('分屏').click();
  await expect(page.locator('.split-preview strong')).toContainText(['临时草稿']);
  await source.press('Control+f');
  await expect(page.locator('.live-surface .cm-search')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.live-surface .cm-search')).toBeHidden();
  await button('实时预览').click();
  const preview = page.getByRole('textbox', { name: '报告正文' });
  await preview.press('Control+z');
  await expect(preview).not.toContainText('临时草稿');
  await expect(preview).toContainText(item);
  await page.getByRole('button', { name: /手动补充/ }).click();
  const manual = page.getByRole('textbox', { name: '手动补充' });
  await manual.click();
  await page.keyboard.insertText(extra);
  await expect(manual).toContainText(extra);
  await button('保存为新版本').click();
  await expect(page.locator('.reports')).toContainText(extra);
  await page.getByRole('button', { name: '版本对比', exact: true }).click();
  await expect(page.locator('.report-diff-box')).toContainText(extra);
  await page.getByRole('button', { name: '正文', exact: true }).click();
  await button('确认报告').click();
  await expect(page.getByRole('combobox', { name: '历史版本' })).toContainText('已确认');
  const downloaded = page.waitForEvent('download');
  await button('导出').click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toMatch(/\.md$/);
  expect(await readFile(await file.path(), 'utf8')).toContain(extra);
  await button('更多导出格式').click();
  const format = page.getByRole('button', { name: /Word 文档/ });
  const doc = page.waitForEvent('download');
  await format.click();
  expect((await doc).suggestedFilename()).toMatch(/\.docx$/);
  await button('生成报告').click();
  await button('取消').click();
  await expect(button('生成报告')).toBeFocused();
  await page.getByRole('combobox', { name: '历史版本' }).click();
  await page.getByRole('option', { name: /V1 ·/ }).first().click();
  await expect(page.locator('.history [aria-current]')).toHaveCount(1);
  await page.setViewportSize({ width: 1100, height: 680 });
  await button('报告历史').click();
  await button('按状态筛选报告').click();
  await button('已确认').click();
  await page.getByRole('searchbox', { name: '搜索报告' }).fill(`  ${extra}  `);
  await expect(page.locator('.history .entry')).toHaveCount(1);
  await page.locator('.history .entry').click();
  await expect(page.locator('.reports article')).toContainText(extra);
  await expect(button('报告历史')).toHaveAttribute('aria-expanded', 'false');
  await page.reload();
  await expect(page.locator('.reports article')).toContainText(extra);
});

test('首次刷新加载报告，Slack 仅审核并返回编辑', async ({ page }) => {
  let ready = false;
  let sends = 0;
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    const report = {
      id: 'daily',
      series: 'first',
      version: 1,
      kind: '日报',
      time: Date.now(),
      title: '工作日报',
      body: '# 工作日报',
      manual: '',
      state: '草稿',
      delivery: '待审核',
      target: '',
      refs: [],
      warnings: ['移动端尚未同步'],
      status: '部分完整',
      rules: '{}',
      filter: { from: '2026-12-18', to: '2026-12-18', ids: [], people: [], team: '', group: '', tag: '' },
      metrics: { count: 1, active: 1 },
    };
    await route.fulfill({ response, json: { ...state, config: { ...state.config, onboard: true, slack: true }, reports: ready ? [report] : [] } });
  });
  await page.route('**/api/reports/review', route => route.fulfill({ json: { target: '研发组', text: '当日进展', token: 'mock', fingerprint: 'test' } }));
  await page.route('**/api/reports/send', async (route) => {
    sends++;
    await route.abort();
  });
  await page.goto('/reports');
  await expect(page.getByText('生成第一份工作报告')).toBeVisible();
  ready = true;
  await page.evaluate(() => {
    const updates = new BroadcastChannel('gitpulse-workspace');
    updates.postMessage('note');
    updates.close();
  });
  await expect(page.locator('.reports article')).toContainText('工作日报');
  await page.getByRole('button', { name: '审核 Slack 消息' }).click();
  await expect(page.getByLabel('最终消息')).toHaveText('当日进展');
  await expect(page.getByText('移动端尚未同步')).toBeVisible();
  await page.getByRole('button', { name: '返回修改' }).click();
  await expect(page.locator('#report-body')).toBeFocused();
  expect(sends).toBe(0);
});
