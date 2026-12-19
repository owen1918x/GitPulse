import { stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join, resolve } from 'node:path';
import process from 'node:process';
import { app, dialog, safeStorage, shell } from 'electron';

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
  async directory(path: string) {
    if (!isAbsolute(path) || !(await stat(path)).isDirectory() || await shell.openPath(path))
      throw new Error('无法打开项目目录');
  },
  async reveal(path: string) {
    if (!isAbsolute(path))
      throw new Error('无法在资源管理器中显示');
    await stat(path);
    shell.showItemInFolder(path);
  },
  pick: async () =>
    (await dialog.showOpenDialog({ properties: ['openDirectory'] })).filePaths[0] || '',
  codec: safeStorage,
  startup(enabled: boolean) {
    if (!app.isPackaged)
      throw new Error('开发模式不支持开机自启动');
    app.setLoginItemSettings({ openAtLogin: enabled });
  },
  isEnabled: () => app.isPackaged && app.getLoginItemSettings().openAtLogin,
};

export async function showStartupRecovery() {
  const dir = resolve(process.env.GITPULSE_HOME || join(homedir(), '.gitpulse'));
  const { response } = await dialog.showMessageBox({
    type: 'error',
    title: 'GitPulse · 启动恢复',
    message: '本地服务未能启动',
    detail: `请先检查磁盘空间和目录读写权限。若刚升级过，请保留整个数据目录，核对升级前的 copy-*.sqlite 备份。请勿删除或覆盖 data.sqlite。\n\n${dir}`,
    buttons: ['打开数据目录并退出', '退出'],
    defaultId: 0,
    cancelId: 1,
  });
  if (response === 0)
    await desktop.directory(dir);
}

export function reportError(error: unknown) {
  const occupied = error instanceof Error && 'code' in error && error.code === 'EADDRINUSE';
  const message = occupied
    ? '本地服务端口已占用，请退出正在运行的开发服务后重试。'
    : error instanceof Error
      ? error.message
      : '桌面操作失败';
  dialog.showErrorBox('GitPulse', message);
}
