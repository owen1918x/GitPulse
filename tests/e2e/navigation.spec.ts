import { expect, test } from '@playwright/test';

test('快捷操作支持键盘筛选、切换页面与退出', async ({ page }) => {
  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: '系统设置' })).toBeVisible();
  await page.keyboard.press('Control+k');
  const input = page.getByRole('combobox', { name: '搜索页面与操作' });
  await expect(input).toBeFocused();
  await input.fill('工作');
  await input.press('ArrowDown');
  await input.press('Enter');
  await expect(page).toHaveURL(/reports$/);
  await expect(page.getByRole('button', { name: '同步并生成' })).toBeVisible();
  await page.getByTitle('快捷操作').click();
  await expect(input).toHaveValue('');
  await input.press('Escape');
  await expect(input).toBeHidden();
});
test('窄屏导航、减少动态效果和设置撤销', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.setViewportSize({ width: 700, height: 780 });
  await page.goto('/tasks');
  await page.getByTitle('展开导航栏').click();
  await page.getByRole('link', { name: '系统设置', exact: true }).click();
  await expect(page.getByRole('heading', { name: '系统设置' })).toBeVisible();
  await expect(page.locator('.route-frame')).toHaveCSS('animation-name', 'none');
  await expect(page.locator('.sidebar')).toBeHidden();
  const limit = page.getByRole('spinbutton', { name: '同步并发数', exact: true });
  const prior = await limit.inputValue();
  await limit.fill(prior === '4' ? '5' : '4');
  await limit.press('Tab');
  await page.getByRole('button', { name: '增加同步并发数' }).click();
  await expect(limit).toHaveValue(prior === '4' ? '6' : '5');
  await page.getByRole('button', { name: '撤销更改' }).click();
  await expect(limit).toHaveValue(prior);
  await expect(page.getByText('有未保存的更改')).toHaveCount(0);
});
