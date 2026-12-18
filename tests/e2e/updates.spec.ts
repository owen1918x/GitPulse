import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

async function openSettings(page: Page, signedUpdates: boolean) {
  await page.addInitScript((signed) => {
    let checked = false;
    Object.assign(window, {
      gitpulseDesktop: {
        getAppInfo: async () => ({ version: '1.0.0', platform: 'win32', shortcut: '', quitOnClose: false }),
        configure: async () => {},
        health: async () => ({ signedUpdates: signed, autoInstall: signed && checked, entries: [], lastUpdate: 'rolled-back' }),
        update: async (action: string) => {
          sessionStorage.setItem('lastAction', action);
          if (action === 'install')
            throw new Error('测试校验失败');
          checked = action === 'check';
          return checked ? '1.1.0' : null;
        },
      },
    });
  }, signedUpdates);
  await page.goto('/settings');
  return () => page.evaluate(() => sessionStorage.getItem('lastAction'));
}

test('安装更新须保存设置并确认，失败可改为下载完整包', async ({ page }) => {
  const action = await openSettings(page, true);
  await expect(page.getByText(/已回滚到原版本/)).toBeVisible();
  await page.getByRole('button', { name: '检查更新', exact: true }).click();
  const install = page.getByRole('button', { name: '更新并重启' });
  const shortcut = page.getByLabel('快速记录快捷键');
  await shortcut.fill('Ctrl+Shift+Y');
  await expect(install).toBeDisabled();
  await shortcut.clear();
  await install.click();
  const dialog = page.getByRole('alertdialog');
  await dialog.getByRole('button', { name: '取消' }).click();
  expect(await action()).toBe('check');
  await install.click();
  await dialog.getByRole('button', { name: '安装并重启' }).click();
  await expect(page.getByText(/测试校验失败/)).toBeVisible();
  expect(await action()).toBe('install');
  await page.getByRole('button', { name: '下载完整安装包' }).click();
  expect(await action()).toBe('download');
});

test('未配置公钥的构建仅允许前往发行页', async ({ page }) => {
  const action = await openSettings(page, false);
  await page.getByRole('button', { name: /GitHub 发行页/ }).click();
  expect(await action()).toBe('releases');
  await expect(page.getByRole('button', { name: '检查更新', exact: true })).toHaveCount(0);
});
