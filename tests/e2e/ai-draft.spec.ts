import { expect, test } from '@playwright/test';

test('报告模板编辑中取消离开可保留草稿，确认后进入工作记录', async ({ page }) => {
  await page.goto('/reports?templates=1');
  const draft = page.getByLabel('写作要求', { exact: true });
  await draft.fill('临时写作要求');
  const notes = page.locator('nav a[href="/notes"]');
  await notes.click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: '取消' }).click();
  await expect(draft).toHaveValue('临时写作要求');
  await notes.click();
  await dialog.getByRole('button', { name: '放弃修改', exact: true }).click();
  await expect(page).toHaveURL(/\/notes$/);
});

test('切换模板保留各自未保存的修改，停用变量给出提示', async ({ page }) => {
  await page.goto('/reports?templates=1');
  const draft = page.getByLabel('写作要求', { exact: true });
  await draft.fill('甲 {{commits}}');
  await expect(page.getByRole('status').filter({ hasText: '已停用' })).toBeVisible();
  await page.getByRole('button', { name: '移除这些变量' }).click();
  await expect(draft).toHaveValue('甲');
  const picker = page.getByRole('combobox', { name: '报告模板', exact: true });
  await picker.click();
  await page.getByRole('option', { name: '个人工作周报' }).click();
  await expect(draft).not.toHaveValue('甲');
  await picker.click();
  await page.getByRole('option', { name: '个人工作日报' }).click();
  await expect(draft).toHaveValue('甲');
  await expect(page.getByText('有未保存的修改')).toBeVisible();
});

test('旧的提示词书签转到报告模板', async ({ page }) => {
  await page.goto('/ai?tab=提示词');
  await expect(page).toHaveURL(/\/reports$/);
  await expect(page.getByLabel('写作要求', { exact: true })).toBeVisible();
});
