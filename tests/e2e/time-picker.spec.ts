import { expect, test } from '@playwright/test';

test('时间面板保留分钟精度，Esc 撤销，禁用状态阻止修改', async ({ page }) => {
  await page.goto('/tasks');
  const trigger = page.getByRole('button', { name: '选择生成时间' });
  await expect(trigger).toBeDisabled();
  await page.getByRole('switch', { name: '每天自动生成本地日报' }).click();
  const field = page.getByRole('group', { name: '生成时间', exact: true });
  const initial = (await field.textContent())?.trim() || '';
  await trigger.click();
  const hour = page.getByRole('listbox', { name: '小时' });
  const minute = page.getByRole('listbox', { name: '分钟' });
  await hour.getByRole('option', { name: '00', exact: true }).click();
  await minute.getByRole('option', { name: '07', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();
  await expect(field).toHaveText(initial);
  await trigger.click();
  await hour.getByRole('option', { name: '00', exact: true }).click();
  await minute.getByRole('option', { name: '07', exact: true }).click();
  await page.getByRole('button', { name: '确定', exact: true }).click();
  await expect(field).toHaveText('00:07');
  await page.getByRole('button', { name: '撤销更改' }).click();
  await expect(trigger).toBeDisabled();
});
test('记录时间允许键盘分段输入', async ({ page }) => {
  await page.goto('/notes?new=1');
  const field = page.getByRole('group', { name: '记录时间', exact: true });
  await field.getByRole('spinbutton').first().focus();
  await page.keyboard.type('2359');
  await expect(field).toHaveText('23:59');
});
