import { expect, test } from '@playwright/test';

test('日期支持闰日、拒绝无效日期，Esc 保持原值', async ({ page }) => {
  await page.goto('/notes?new=1');
  const date = page.getByRole('textbox', { name: '记录日期' });
  await date.fill('20240229');
  await date.press('Enter');
  await expect(date).toHaveValue('2024-02-29');
  await date.press('Alt+ArrowDown');
  await expect(page.locator('[data-slot=calendar]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(date).toHaveValue('2024-02-29');
  await date.fill('2025-02-29');
  await date.press('Tab');
  await expect(date).toHaveAttribute('aria-invalid', 'true');
  await date.press('Escape');
  await expect(date).toHaveValue('2024-02-29');
});
test('保存出现可关闭提示，取消删除保留记录', async ({ page }) => {
  await page.goto('/notes?new=1');
  const text = `控件回归 ${Date.now()}`;
  await page.getByRole('textbox', { name: '记录内容' }).fill(text);
  await page.getByRole('button', { name: '保存记录' }).click();
  const toast = page.locator('[data-sonner-toast]').filter({ hasText: '已保存工作记录' });
  await expect(toast).toBeVisible();
  await toast.getByRole('button').click();
  await expect(toast).toBeHidden();
  const remove = page.getByRole('button', { name: '删除记录' }).first();
  await remove.click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByRole('button', { name: '取消' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(remove).toBeFocused();
  await expect(page.getByText(text, { exact: true })).toBeVisible();
});
