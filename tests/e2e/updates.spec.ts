import type { Page } from '@playwright/test';
import { expect, test } from '@playwright/test';

async function openSettings(page: Page, signedUpdates: boolean) {
  await page.addInitScript((signed) => {
    let checked = false;
    let listener: ((v: unknown) => void) | undefined;
    Object.assign(window, {
      gitpulseDesktop: {
        getAppInfo: async () => ({ version: '1.0.0', platform: 'win32', shortcut: '', quitOnClose: false }),
        updateNotes: async () => '- 新增下载进度\n- <img src="bad">不会执行',
        onUpdateProgress: (task: string, cb: typeof listener) => {
          sessionStorage.setItem('task', task);
          listener = cb;
          return () => {
            listener = undefined;
            sessionStorage.setItem('detached', 'true');
          };
        },
        configure: async () => {},
        health: async () => ({ signedUpdates: signed, autoInstall: signed && checked, entries: [], lastUpdate: 'rolled-back' }),
        update: async (action: string, task?: string) => {
          sessionStorage.setItem('lastAction', action);
          if (action === 'check' && sessionStorage.getItem('offline'))
            throw new Error('offline');
          if (action === 'install')
            throw new Error('测试校验失败');
          if (action === 'download' && sessionStorage.getItem('pause')) {
            if (task !== sessionStorage.getItem('task'))
              throw new Error('任务标识不匹配');
            listener?.({ phase: 'downloading', received: 1024 });
            await new Promise<void>(resolve => window.addEventListener('advance', () => resolve(), { once: true }));
            listener?.({ phase: 'downloading', received: 1024, total: 4096 });
            await new Promise<void>(resolve => window.addEventListener('finish', () => resolve(), { once: true }));
          }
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

test('日志仅展示文本，完整包进度支持未知大小并在结束后退订', async ({ page }) => {
  await openSettings(page, true);
  await page.getByRole('button', { name: '检查更新', exact: true }).click();
  await expect(page.getByText('新增下载进度')).toBeVisible();
  await expect(page.getByText('<img src="bad">不会执行')).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem('pause', '1'));
  await page.getByRole('button', { name: '下载完整安装包' }).click();
  const meter = page.getByRole('progressbar', { name: '正在下载' });
  await expect(meter).toBeVisible();
  await expect(meter).not.toHaveAttribute('aria-valuenow');
  await expect(page.getByText('1 KB', { exact: true })).toBeVisible();
  await page.evaluate(() => window.dispatchEvent(new Event('advance')));
  await expect(meter).toHaveAttribute('aria-valuenow', '25');
  await page.evaluate(() => window.dispatchEvent(new Event('finish')));
  await expect(meter).toHaveCount(0);
  expect(await page.evaluate(() => sessionStorage.getItem('detached'))).toBe('true');
});

test('稍后提醒跨重载生效，到期后可定位到设置', async ({ page }) => {
  await page.clock.install();
  await openSettings(page, true);
  await page.getByRole('button', { name: '检查更新', exact: true }).click();
  await page.getByRole('button', { name: /稍后提醒/ }).click();
  await expect(page.getByRole('button', { name: /取消提醒/ })).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('heading', { name: '工作台' })).toBeVisible();
  await page.clock.fastForward(3500000);
  const view = page.getByRole('button', { name: '查看更新' });
  await expect(view).toHaveCount(0);
  await page.evaluate(() => sessionStorage.setItem('offline', 'true'));
  await page.clock.fastForward(105000);
  const retry = page.getByRole('button', { name: '重试', exact: true });
  await expect(retry).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem('offline'));
  await retry.click();
  await view.click();
  await expect(page.getByText('发现新版本 1.1.0')).toBeInViewport();
  await page.getByRole('button', { name: '知道了' }).click();
  await page.reload();
  await page.getByRole('button', { name: '系统设置', exact: true }).click();
  await expect(page.getByRole('button', { name: '检查更新', exact: true })).toBeVisible();
  await expect(page.getByText(/已回滚到原版本/)).toHaveCount(0);
});
