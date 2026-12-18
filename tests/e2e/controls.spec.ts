import { expect, test } from '@playwright/test';

test('下拉框支持键盘选择、退出、数字值和切换主题', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '日期、人员和高级筛选' }).click();
  const date = page.getByRole('combobox', { name: '日期范围' });
  await date.press('Enter');
  await expect(page.getByRole('option', { name: '今日', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('option', { name: '今日', exact: true })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option', { name: '昨日', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(date).toHaveText('昨日');
  await expect(date).toBeFocused();
  const days = page.getByRole('combobox', { name: '趋势区间' });
  await days.click();
  await page.getByRole('option', { name: '近 30 天' }).click();
  await expect(days).toHaveText('近 30 天');
  await page.getByTitle(/切换主题/).click();
  await page.getByTitle(/切换主题/).click();
  await date.click();
  await page.keyboard.press('Escape');
  await expect(date).toBeFocused();
  await expect(date).toHaveText('昨日');
});
test('工作记录分类既能选择，也能保留自定义输入', async ({ page }) => {
  await page.goto('/notes?new=1');
  const field = page.getByRole('combobox', { name: '分类' });
  await field.click();
  await page.getByRole('option', { name: '评审' }).click();
  await expect(field).toHaveValue('评审');
  await field.fill('设计走查');
  await field.press('Tab');
  await expect(field).toHaveValue('设计走查');
});
test('定时任务开关控制下拉框，撤销后恢复', async ({ page }) => {
  await page.goto('/tasks');
  const field = page.getByRole('combobox', { name: '没有有效提交时' });
  await expect(field).toBeDisabled();
  await page.getByRole('switch', { name: '每天自动生成本地日报' }).click();
  await field.click();
  await page.getByRole('option', { name: '草稿' }).click();
  await expect(field).toHaveText('生成草稿');
  await page.getByRole('button', { name: '撤销更改' }).click();
  await expect(field).toBeDisabled();
});
