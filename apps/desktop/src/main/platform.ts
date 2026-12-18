import { homedir } from 'node:os';
import { delimiter, join } from 'node:path';
import process from 'node:process';
import { app, dialog, safeStorage } from 'electron';

export function preparePlatform() {
  if (process.platform !== 'darwin')
    return;
  // Finder doesn't inherit paths configured in an interactive shell.
  const paths = [
    process.env.PATH,
    '/opt/homebrew/bin',
    '/usr/local/bin',
    join(homedir(), '.local/bin'),
  ];
  process.env.PATH = paths.filter(Boolean).join(delimiter);
}

export const desktop = {
  pick: async () =>
    (await dialog.showOpenDialog({ properties: ['openDirectory'] })).filePaths[0] || '',
  codec: safeStorage,
  startup(enabled: boolean) {
    app.setLoginItemSettings({ openAtLogin: enabled });
  },
  isEnabled: () => app.getLoginItemSettings().openAtLogin,
};

export function reportError(error: unknown) {
  const occupied = error instanceof Error && 'code' in error && error.code === 'EADDRINUSE';
  const message = occupied
    ? '本地服务端口已占用，请退出正在运行的开发服务后重试。'
    : error instanceof Error
      ? error.message
      : '桌面操作失败';
  dialog.showErrorBox('GitPulse', message);
}
