import { expect, test } from '@playwright/test';

test('导入配置仅在确认后读取仓库，强制关闭新项目的统计、同步与 AI', async ({ page }) => {
  const target = {
    id: 'mock',
    name: '样本',
    path: '/demo/project',
    enabled: true,
    sync: true,
    ai: true,
    deep: true,
    group: '示例',
    tags: '',
    ignore: '',
    selected: [],
    refs: [],
    description: '',
    color: '#087f68',
  };
  let scans = 0;
  let saved: unknown;
  await page.route('**/api/scan', async (r) => {
    scans++;
    await r.fulfill({ json: [target] });
  });
  await page.route('**/api/projects', async (r) => {
    saved = r.request().postDataJSON();
    await r.fulfill({ json: { ok: true } });
  });
  await page.goto('/settings');
  await page.getByRole('button', { name: '数据管理' }).click();
  await page.locator('.settings input[type=file]').setInputFiles({
    name: 'demo.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        version: 1,
        projects: [target],
        templates: [],
        slack: true,
        secret: 'never-import',
      }),
    ),
  });
  await expect(page.locator('.settings pre')).toContainText(target.name);
  await expect(page.locator('.settings pre')).not.toContainText('never-import');
  expect(scans).toBe(0);
  expect(saved).toBeUndefined();
  const trigger = page.getByRole('button', { name: '确认导入' });
  await trigger.click();
  const confirmation = page.getByRole('alertdialog', { name: '导入配置？' });
  await expect(confirmation.getByRole('button', { name: '取消' })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(confirmation).toHaveCount(0);
  await expect(trigger).toBeFocused();
  expect(scans).toBe(0);
  expect(saved).toBeUndefined();
  await trigger.click();
  await confirmation.getByRole('button', { name: '读取并导入' }).click();
  await expect
    .poll(() => saved)
    .toEqual([expect.objectContaining({ sync: false, ai: false, enabled: false, deep: false })]);
  expect(scans).toBe(1);
});
test('任务中心可查看定时偏好和执行日志，无需发起任务', async ({ page }) => {
  await page.goto('/tasks');
  await expect(page.getByText('每天自动生成本地日报')).toBeVisible();
  await page.getByRole('button', { name: '执行记录' }).click();
  await expect(page.getByPlaceholder('搜索最近 250 条日志')).toBeVisible();
});
test('从页面打开设置不触发离开确认，设置内链接在有未保存修改时先确认', async ({ page }) => {
  await page.goto('/tasks');
  await page.getByRole('switch', { name: '每天自动生成本地日报' }).click();
  await expect(page.getByText('有未保存的更改')).toBeVisible();
  await page.getByRole('link', { name: '启动与备份' }).click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: '基础设置', level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\/tasks$/);

  await dialog.getByRole('button', { name: '数据管理', exact: true }).click();
  await dialog.getByRole('switch', { name: '每日自动备份' }).click();
  await dialog.getByRole('button', { name: '隐私与权限', exact: true }).click();
  const leave = page.getByRole('link', { name: /管理 AI/ });
  await leave.click();
  await page.getByRole('alertdialog').getByRole('button', { name: '取消' }).click();
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(dialog.getByRole('heading', { name: '隐私与权限', level: 1 })).toBeVisible();

  // The task page and the dialog each guard their own unsaved changes.
  await leave.click();
  const discard = page.getByRole('alertdialog').last().getByRole('button', { name: '放弃修改' });
  await discard.click();
  await expect(page).toHaveURL(/\/tasks$/);
  await discard.click();
  await expect(page.getByRole('alertdialog')).toHaveCount(0);
  await expect(page).toHaveURL(/\/ai\?tab=/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
test('窄屏下弹窗贴底呈现为 Sheet', async ({ page }) => {
  await page.setViewportSize({ width: 600, height: 800 });
  await page.goto('/settings');
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('heading', { name: '基础设置', level: 1 })).toBeVisible();
  await expect.poll(async () => {
    const box = await dialog.boundingBox();
    return box && [Math.round(box.x), Math.round(box.width), Math.round(box.y + box.height)];
  }).toEqual([0, 600, 800]);
  await page.setViewportSize({ width: 390, height: 650 });
  const nav = dialog.getByRole('group', { name: '设置分组' });
  await expect.poll(() => nav.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  for (const name of ['统计规则', '数据管理', '隐私与权限', '基础设置']) {
    const tab = nav.getByRole('button', { name });
    await expect(tab).toBeInViewport({ ratio: 1 });
    await tab.click();
    await expect(dialog.getByRole('heading', { name, level: 1 })).toBeVisible();
  }
});
