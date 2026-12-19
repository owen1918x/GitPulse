import { expect, test } from '@playwright/test';

test('人员管理支持跨筛选合并、团队调整和失败后重试', async ({ page }) => {
  const authors = ['Chen', 'Lin', 'CI'].map((author, i) => ({
    author,
    email: `${author.toLowerCase()}@example.test`,
    name: author,
    team: i === 0 ? '客户端' : '',
    bot: i === 2,
  }));
  let aliases: Record<string, { name: string, team: string, bot: boolean }> = {};
  let fail = true;
  await page.route('**/api/state', async (route) => {
    const response = await route.fetch();
    const state = await response.json();
    await route.fulfill({ response, json: { ...state, config: { ...state.config, me: '', meId: '', following: [], aliases, onboard: true } } });
  });
  await page.route('**/api/stats', route => route.fulfill({ json: { people: authors.map(p => ({ ...p, ...aliases[p.email] })) } }));
  await page.route('**/api/config', async (route) => {
    if (fail) {
      fail = false;
      await route.fulfill({ status: 500, json: { message: '保存失败' } });
      return;
    }
    aliases = route.request().postDataJSON().aliases;
    await route.fulfill({ json: {} });
  });
  await page.goto('/people');
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const rows = page.locator('.roster .person');
  await expect(button('已关注')).toHaveAttribute('aria-pressed', 'true');
  await expect(rows).toHaveCount(0);
  await button('查看全部人员').click();
  await expect(rows).toHaveCount(3);
  await rows.first().press('ArrowDown');
  await expect(rows.nth(1)).toBeFocused();
  await rows.nth(1).press('Enter');
  await expect(page.locator('.details h2')).toHaveText('Lin');
  await button('自动化').click();
  await expect(rows).toHaveCount(1);
  await button('开发者').click();
  const check = (name: string) => page.getByRole('checkbox', { name, exact: true });
  await check('chen@example.test').check();
  const search = page.getByRole('searchbox');
  await search.fill('Lin');
  await check('lin@example.test').check();
  await expect(page.locator('.directory .selected')).toContainText('1 个隐藏项');
  await button('合并身份').click();
  const modal = page.getByRole('dialog');
  await expect(modal).toContainText('chen@example.test');
  await modal.getByPlaceholder('请输入显示名称').fill('陈林');
  await button('确认合并').click();
  await expect(modal.getByRole('alert')).toContainText('保存失败');
  expect(aliases).toEqual({});
  await button('确认合并').click();
  await expect(modal).toHaveCount(0);
  await search.clear();
  await expect(rows).toHaveText([/陈林/, /陈林/]);
  expect(Object.keys(aliases)).toEqual(['chen@example.test', 'lin@example.test']);
  await check('全选').check();
  await button('批量设置团队').click();
  await expect(button('保存团队')).toBeDisabled();
  await modal.getByPlaceholder('选择现有团队或输入新团队名').fill('基础架构');
  await button('保存团队').click();
  await expect(modal).toHaveCount(0);
  await expect(page.locator('.details')).toContainText('基础架构');
  expect(Object.values(aliases).map(p => p.team)).toEqual(['基础架构', '基础架构']);
  await button('还原身份').click();
  await page.getByRole('alertdialog').getByRole('button', { name: '取消' }).click();
  await expect(rows).toHaveText([/陈林/, /陈林/]);
  await button('自动化规则').click();
  await expect(modal.getByLabel('匹配规则')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(button('自动化规则')).toBeFocused();
});
