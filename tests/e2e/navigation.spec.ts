import { expect, test } from '@playwright/test';

test('快捷操作支持键盘筛选、切换页面与退出', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台' })).toBeVisible();
  await page.keyboard.press('Control+k');
  const input = page.getByRole('combobox', { name: '搜索页面与操作' });
  await expect(input).toBeFocused();
  await page.getByRole('dialog').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)));
  const position = await input.boundingBox();
  await input.fill('不匹配任何命令的测试关键词');
  await expect(page.getByText('没有匹配的页面或操作')).toBeVisible();
  expect((await input.boundingBox())?.y).toBe(position?.y);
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
  await page.getByRole('button', { name: '展开导航栏' }).click();
  await page.getByRole('button', { name: '系统设置', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('系统设置');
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

test('图标按钮悬停显示文字提示与快捷键，不再叠加原生提示', async ({ page }) => {
  await page.goto('/');
  const toggle = page.getByRole('button', { name: '切换导航栏' });
  await expect(toggle).not.toHaveAttribute('title');
  await toggle.hover();
  const tip = page.locator('[data-slot=tooltip-content]');
  await expect(tip).toBeVisible();
  await expect(tip).toContainText('切换导航栏');
  await expect(tip.locator('kbd')).toHaveText(/(Ctrl|⌘) \\/);
});
