import type { Handoff } from './update-helper';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { app } from 'electron';

declare const __UPDATE_HELPER__: string;
let pending: (() => Promise<void>) | undefined;
export function lastUpdate() {
  try {
    const file = join(app.getPath('userData'), 'last-update');
    const value = readFileSync(file, 'utf8');
    if (value === 'installed' || value === 'rolled-back' || value === 'failed')
      return { lastUpdate: value, updateTime: statSync(file).mtimeMs } as const;
  }
  catch { /* No update has been attempted. */ }
}
export async function finishHandoff() {
  await pending?.();
}
export async function prepareInstall(bytes: Uint8Array, release: { version: string, sha256: string }, prepareUpdate: () => Promise<boolean>) {
  if (pending)
    throw new Error('更新状态无效');
  const parent = process.platform === 'darwin'
    ? resolve(dirname(realpathSync.native(process.execPath)), '../../..')
    : process.resourcesPath;
  const stage = await mkdtemp(join(parent, process.platform === 'darwin' ? 'GitPulse-Recovery-' : '.gitpulse-')).catch(() => {
    throw new Error('无法写入应用目录，请先将客户端安装到可写目录，或下载完整安装包');
  });
  try {
    await writeFile(join(stage, 'next.bin'), bytes, { flag: 'wx' });
    const plan: Handoff = {
      stage,
      parent: process.pid,
      profile: app.getPath('userData'),
      sha256: release.sha256,
      version: release.version,
    };
    const child = spawn(process.execPath, ['-e', __UPDATE_HELPER__], {
      detached: true,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', GITPULSE_HOME: process.env.GITPULSE_HOME ? resolve(process.env.GITPULSE_HOME) : undefined },
    });
    try {
      const [ready] = await once(child, 'message', { signal: AbortSignal.timeout(10000) });
      if (ready !== 'ready' || !await prepareUpdate())
        throw new Error('无法启动更新程序');
    }
    catch (error) {
      child.kill();
      throw error;
    }
    pending = () => new Promise<void>((resolve, reject) => {
      child.send(plan, error => error ? reject(error) : resolve());
    });
    setImmediate(() => app.quit());
  }
  catch {
    await rm(stage, { recursive: true, force: true }).catch(() => {});
    throw new Error('无法准备更新，请等待后台任务完成，或下载完整安装包');
  }
}
