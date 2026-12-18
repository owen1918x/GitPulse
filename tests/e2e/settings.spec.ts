import { expect, test } from '@playwright/test';

test('导入配置仅在确认后读取仓库，强制关闭新项目的统计、同步与 AI', async ({ page }) => {
  const target = {
    id: 'mock',
    name: '样本',
    path: '/demo/project',
    enabled: true,
    sync: true,
    ai: true,
    deep: true,
    group: '示例',
    tags: '',
    ignore: '',
    selected: [],
    refs: [],
    description: '',
    color: '#087f68',
  };
  let scans = 0;
  let saved: unknown;
  await page.route('**/api/scan', async (r) => {
    scans++;
    await r.fulfill({ json: [target] });
  });
  await page.route('**/api/projects', async (r) => {
    saved = r.request().postDataJSON();
    await r.fulfill({ json: { ok: true } });
  });
  await page.goto('/settings');
  await page.getByRole('button', { name: '数据管理' }).click();
  await page.locator('.settings input[type=file]').setInputFiles({
    name: 'demo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        projects: [target],
        templates: [],
        slack: true,
        secret: 'never-import',
      }),
    ),
  });
  await expect(page.locator('.settings pre')).toContainText(target.name);
  await expect(page.locator('.settings pre')).not.toContainText('never-import');
  expect(scans).toBe(0);
  expect(saved).toBeUndefined();
  const trigger = page.getByRole('button', { name: '确认导入' });
  await trigger.click();
  const confirmation = page.getByRole('alertdialog', { name: '导入配置？' });
  await expect(confirmation.getByRole('button', { name: '取消' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(confirmation).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(scans).toBe(0);
  expect(saved).toBeUndefined();
  await trigger.click();
  await confirmation.getByRole('button', { name: '读取并导入' }).click();
  await expect
    .poll(() => saved)
    .toEqual([expect.objectContaining({ sync: false, ai: false, enabled: false, deep: false })]);
  expect(scans).toBe(1);
});
test('任务中心可查看定时偏好和执行日志，无需发起任务', async ({ page }) => {
  await page.goto('/tasks');
  await expect(page.getByText('每天自动生成本地日报')).toBeVisible();
  await page.getByRole('button', { name: '执行记录' }).click();
  await expect(page.getByPlaceholder('搜索最近 250 条日志')).toBeVisible();
});
