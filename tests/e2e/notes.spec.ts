import { expect, test } from '@playwright/test';

test('工作记录按日期分组，跨月搜索与编辑后保持键盘位置', async ({ page }) => {
  const notes = [
    { id: 'a', date: '2026-03-01', time: '14:30', text: '交付清单', category: '评审', pid: 'app' },
    { id: 'b', date: '2026-03-01', time: '09:10', text: '晨会', category: '会议', pid: '' },
    ...Array.from({ length: 12 }, (_, i) => ({ id: String(i), date: '2026-02-28', time: '10:00', text: `整理接口 ${i}`, category: '开发', pid: '' })),
    { id: 'c', date: '2026-02-28', time: '08:20', text: '历史任务'.repeat(100), category: '调研', pid: '' },
  ];
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    await route.fulfill({ response, json: { ...state, notes, config: { ...state.config, zone: 'Asia/Shanghai', onboard: true }, projects: [{ id: 'app', name: 'gitpulse-web', tags: '', enabled: true }] } });
  });
  await page.route('**/api/notes/save', async (route) => {
    const update = route.request().postDataJSON();
    const note = notes.find(n => n.id === update.id);
    if (!note)
      throw new Error('未找到要编辑的记录');
    Object.assign(note, update);
    await route.fulfill({ json: note });
  });
  await page.goto('/notes');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const selected = page.locator('.month [aria-pressed=true]');
  await button('时间线').click();
  await page.locator('.day-label button').first().click();
  await expect(selected).toHaveAccessibleName('2026-03-01，2 条记录');
  await selected.press('ArrowLeft');
  await expect(selected).toHaveAccessibleName('2026-02-28，13 条记录');
  await expect(selected).toBeFocused();
  await selected.press('ArrowRight');
  await expect(selected).toHaveAccessibleName('2026-03-01，2 条记录');
  const search = page.getByRole('searchbox', { name: '搜索记录' });
  await search.fill('历史任务');
  await button('在全部记录中搜索').click();
  await expect(page.locator('.timeline article')).toHaveCount(1);
  await button('展开全文').click();
  await expect(page.locator('.timeline article p')).toHaveText(notes[14].text);
  await search.press('Escape');
  await expect(page.locator('.day-label')).toHaveCount(2);
  const edit = page.getByRole('button', { name: '编辑记录', exact: true });
  await edit.first().press('ArrowDown');
  await expect(edit.nth(1)).toBeFocused();
  await edit.last().click();
  const body = page.getByRole('textbox', { name: '记录内容' });
  await expect(body).toBeFocused();
  await expect(body).toBeInViewport();
  await body.fill('补齐历史任务');
  await body.press('Escape');
  await page.getByRole('alertdialog').getByRole('button', { name: '取消' }).click();
  await expect(body).toHaveText('补齐历史任务');
  await body.press('End');
  await page.keyboard.insertText(' @git');
  await expect(page.locator('.mention-popover')).toBeVisible();
  await body.press('Shift+Enter');
  await expect(body).toContainText('@git');
  await body.press('Backspace');
  await expect(page.locator('.mention-popover')).toBeVisible();
  await body.press('Control+Enter');
  await expect(page.getByText('补齐历史任务 @git', { exact: true })).toBeVisible();
  await expect(edit.last()).toBeFocused();
  await page.locator('.day-label button').last().click();
  await expect(button('日历')).toHaveAttribute('aria-pressed', 'true');
  await expect(selected).toHaveAccessibleName('2026-02-28，13 条记录');
  await search.fill('  08:20  ');
  await expect(page.locator('.timeline article')).toHaveCount(1);
});
