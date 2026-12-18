import type { Handoff } from './update-helper';
import type { Release } from './update-policy';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import process from 'node:process';
import { app } from 'electron';

declare const __WINDOWS_HELPER__: string;
let pending: (() => Promise<void>) | undefined;
export function lastUpdate() {
  try {
    const value = readFileSync(join(app.getPath('userData'), 'last-update'), 'utf8');
    if (value === 'installed' || value === 'rolled-back' || value === 'failed')
      return value;
  }
  catch { /* No update has been attempted. */ }
}
export async function finishHandoff() {
  await pending?.();
}
export async function prepareInstall(bytes: Uint8Array, release: Release, prepareUpdate: () => Promise<boolean>) {
  if (pending || !release.patch)
    throw new Error('更新状态无效');
  const stage = await mkdtemp(join(process.resourcesPath, '.gitpulse-'));
  try {
    await writeFile(join(stage, 'next.bin'), bytes, { flag: 'wx' });
    const plan: Handoff = {
      stage,
      parent: process.pid,
      profile: app.getPath('userData'),
      sha256: release.patch.sha256,
      version: release.version,
    };
    const child = spawn(process.execPath, ['-e', __WINDOWS_HELPER__], {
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
