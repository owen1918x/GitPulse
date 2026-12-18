import { expect, test } from '@playwright/test';

test('折叠详情后从时间线切回日历会显示月历', async ({ page }) => {
  await page.goto('/notes');
  await page.getByTitle('切换详情面板').click();
  await expect(page.getByText('月度概览')).toBeHidden();
  await page.getByRole('button', { name: '时间线', exact: true }).click();
  await page.getByRole('button', { name: '日历', exact: true }).click();
  await expect(page.getByText('月度概览')).toBeVisible();
});

test('长邮箱和团队名称不撑高人员行', async ({ page }) => {
  const person = { name: '小王', email: 'developer-with-long-name@example.test', author: '王', team: '开发团队'.repeat(10), bot: false };
  await page.route('**/api/stats', route => route.fulfill({ json: { people: [person] } }));
  await page.goto('/people');
  const row = page.locator('tbody tr').filter({ hasText: person.email });
  await expect(row).toBeVisible();
  const height = await row.evaluate(node => (node as HTMLElement).offsetHeight);
  expect(height).toBeGreaterThanOrEqual(36);
  expect(height).toBeLessThanOrEqual(40);
  await expect(page.locator('.split-detail')).toContainText(person.email);
});

test.describe('任务时间', () => {
  test.use({ timezoneId: 'UTC' });
  test('最近执行和执行记录均使用配置时区', async ({ page }) => {
    await page.route('**/api/state', async (route) => {
      const response = await route.fetch();
      const state = await response.json();
      state.config.zone = 'Asia/Shanghai';
      state.logs = [{ type: '同步', message: '已完成', time: Date.UTC(2026, 0, 2, 8, 30) }];
      await route.fulfill({ response, json: state });
    });
    await page.goto('/tasks');
    await page.getByRole('button', { name: /执行记录/ }).click();
    await expect(page.locator('tbody')).toContainText('16:30');
    await expect(page.locator('.split-detail')).toContainText('16:30');
  });
});
