import { expect, test } from '@playwright/test';

test('桌面布局记忆、紧凑模式和快捷窗口', async ({ page }) => {
  await page.goto('/');
  const detail = page.getByRole('separator', { name: '详情面板宽度' });
  await detail.press('ArrowLeft');
  const width = await page.locator('.split-detail').evaluate(el => el.clientWidth);
  await page.reload();
  await expect.poll(() => page.locator('.split-detail').evaluate(el => el.clientWidth)).toBe(width);
  await detail.press('Home');
  await page.getByTitle('切换详情面板').click();
  await expect(page.locator('.split-detail')).toHaveCount(0);
  await page.getByTitle('切换详情面板').click();
  await page.getByRole('button', { name: '系统设置', exact: true }).click();
  await page.getByRole('combobox', { name: '信息密度' }).click();
  await page.getByRole('option', { name: '紧凑' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-density', 'compact');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Control+k');
  const commands = page.getByRole('combobox', { name: '搜索页面与操作' });
  await commands.fill('快速记录');
  await commands.press('Enter');
  const draft = page.getByRole('textbox', { name: '工作内容' });
  await draft.click();
  await page.keyboard.type('独立窗口回归');
  await draft.press('Shift+Enter');
  await page.keyboard.type('第二行');
  await expect(draft).toContainText('独立窗口回归');
  await expect(draft).toContainText('第二行');
  await draft.press('Escape');
  await expect(draft).toBeHidden();
  await page.keyboard.press('Control+k');
  await commands.fill('托盘');
  await commands.press('Enter');
  await expect(page.locator('.tray-panel')).toContainText('今日开发');
  await page.getByRole('button', { name: '收起', exact: true }).click();
  await expect(page.locator('.tray-panel')).toBeHidden();
});
test('浅色与深色的侧栏命令和扫描弹窗', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('/projects');
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await expect(page.locator('html')).toHaveCSS('color-scheme', colorScheme);
    await page.getByTitle('快捷操作', { exact: true }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('combobox')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    const add = page.getByRole('button', { name: '添加项目', exact: true }).first();
    await add.click();
    await expect(dialog).toHaveAccessibleName('扫描本地仓库');
    await expect(dialog.getByRole('button', { name: '开始扫描' })).toBeInViewport();
    expect(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(add).toBeFocused();
  }
});
