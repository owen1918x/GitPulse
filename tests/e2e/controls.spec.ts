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
  await page.getByRole('button', { name: '切换主题' }).click();
  await page.getByRole('button', { name: '切换主题' }).click();
  await date.click();
  await page.keyboard.press('Escape');
  await expect(date).toBeFocused();
  await expect(date).toHaveText('昨日');
  await date.click();
  await page.getByRole('option', { name: '自定义', exact: true }).click();
  const start = page.getByRole('textbox', { name: '开始日期', exact: true });
  await expect(start).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.getByRole('textbox', { name: '结束日期', exact: true })).toHaveValue(await start.inputValue());
});
test('下拉层打开时只做入场位移，结束后不再跳动', async ({ page }) => {
  await page.goto('/settings');
  const trigger = page.getByRole('combobox', { name: '外观' });
  await expect(trigger).toBeVisible();
  const sampling = page.evaluate(() => new Promise<number[]>((resolve) => {
    const tops: number[] = [];
    const sample = (start?: number) => {
      const content = document.querySelector('[data-slot=select-content]');
      if (content)
        tops.push(content.getBoundingClientRect().top);
      const now = performance.now();
      if (content && start !== undefined && now - start > 400)
        resolve(tops);
      else
        requestAnimationFrame(() => sample(content ? (start ?? now) : undefined));
    };
    sample();
  }));
  await trigger.click();
  const tops = await sampling;
  expect(tops.at(-1)! - Math.min(...tops)).toBeLessThanOrEqual(2.01);
});
test('贡献日历与 GitHub 一致，默认按提交次数着色', async ({ page }) => {
  await page.goto('/analytics');
  const metric = page.getByRole('combobox', { name: '日历着色指标' });
  await expect(metric).toHaveText('提交次数');
  await metric.click();
  await expect(page.getByRole('option').first()).toHaveText('提交次数');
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
