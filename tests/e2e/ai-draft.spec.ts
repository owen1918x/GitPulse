import { expect, test } from '@playwright/test';

test('提示词编辑中取消离开可保留草稿，确认后进入工作记录', async ({ page }) => {
  await page.goto('/ai');
  await page.getByRole('button', { name: '提示词', exact: true }).click();
  const draft = page.getByLabel('编辑提示词', { exact: true });
  await draft.fill('临时提示词');
  const notes = page.locator('nav a[href="/notes"]');
  await notes.click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(draft).toHaveValue('临时提示词');
  await notes.click();
  await dialog.getByRole('button', { name: '离开', exact: true }).click();
  await expect(page).toHaveURL(/\/notes$/);
});
