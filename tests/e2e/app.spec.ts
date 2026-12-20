import { expect, test } from '@playwright/test';

test('首次访问及模块切换', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台' })).toBeVisible();
  await page.screenshot({ path: 'test-results/home.png' });
  await page.getByText('设置指南').click();
  await expect(page.getByText('完成引导')).toBeVisible();
  await page.getByRole('button', { name: '切换主题' }).click();
  await page.getByRole('button', { name: '切换主题' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.screenshot({ path: 'test-results/night.png' });
  for (const [path, name] of [
    ['analytics', '统计分析'],
    ['people', '人员管理'],
    ['ai', 'AI 管理'],
    ['tasks', '任务中心'],
    ['projects', '项目管理'],
  ]) {
    await page.locator(`nav a[href="/${path}"]`).click();
    await expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible();
    await page.waitForTimeout(250);
    await expect(page.locator('[data-sonner-toast]')).toHaveCount(0);
    await page.screenshot({ path: `test-results/${path}.png` });
  }
  await page.locator('nav a[href="/files"]').click();
  await expect(page.getByRole('region', { name: '项目文件' })).toBeVisible();
  await page.getByRole('button', { name: '系统设置', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('系统设置');
  await page.keyboard.press('Escape');
  expect(errors).toEqual([]);
  expect((await request.post('/api/state')).status()).toBe(403);
  expect(
    (
      await request.post('/api/state', {
        headers: { 'Origin': 'https://invalid.example', 'x-gitpulse': '1' },
      })
    ).status(),
  ).toBe(403);
});
