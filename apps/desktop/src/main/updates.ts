import type { UpdateAction, UpdateResult } from '../ipc/contract';
import type { Release } from './update-policy';
import { Buffer } from 'node:buffer';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { app, net, shell } from 'electron';
import { prepareInstall } from './handoff';
import { checkDownload, verifyManifest } from './update-policy';

declare const __UPDATE_PUBLIC_KEY__: string;
const root = 'https://github.com/owen1918x/GitPulse/releases/';
const key = __UPDATE_PUBLIC_KEY__;
async function download(path: string, max: number) {
  const response = await net.fetch(root + path, {
    credentials: 'omit',
    headers: { 'Cache-Control': 'no-store' },
    signal: AbortSignal.timeout(120000),
  });
  if (!response.ok || !response.body)
    throw new Error('无法获取版本文件，请检查发行版本和网络连接');
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done)
        break;
      size += value.byteLength;
      if (size > max)
        throw new Error('更新文件超出限制');
      chunks.push(value);
    }
    return Buffer.concat(chunks);
  }
  finally {
    await reader.cancel().catch(() => {});
  }
}
export function updateManager(prepareUpdate: () => Promise<boolean>) {
  let candidate: Release | null = null;
  let busy = false;
  const autoInstall = () => Boolean(process.platform === 'win32' && app.isPackaged && candidate?.patch?.electron === process.versions.electron);
  const run = async (action: UpdateAction): Promise<UpdateResult> => {
    if (action === 'releases') {
      await shell.openExternal(root);
      return null;
    }
    if (!key)
      throw new Error('此构建未配置更新公钥');
    if (busy)
      throw new Error('更新操作进行中');
    busy = true;
    try {
      if (action === 'check') {
        candidate = null;
        const data = await download(
          `latest/download/gitpulse-${process.platform}-${process.arch}.json`,
          16384,
        );
        candidate = verifyManifest(
          data.toString(),
          key,
          process.platform,
          process.arch,
          app.getVersion(),
        );
        return candidate?.version || null;
      }
      if (!candidate)
        throw new Error('请先检查版本');
      if (action === 'install') {
        if (!autoInstall() || !candidate.patch)
          throw new Error('请下载完整安装包');
        const bytes = await download(`download/v${candidate.version}/${candidate.patch.file}`, 100 * 1024 * 1024);
        checkDownload(bytes, candidate.patch);
        await prepareInstall(bytes, candidate, prepareUpdate);
        return candidate.version;
      }
      const bytes = await download(
        `download/v${candidate.version}/${candidate.file}`,
        350 * 1024 * 1024,
      );
      checkDownload(bytes, candidate);
      const directory = await mkdtemp(join(app.getPath('downloads'), 'GitPulse-'));
      const file = join(directory, candidate.file);
      await writeFile(file, bytes, { flag: 'wx' });
      shell.showItemInFolder(file);
      return candidate.version;
    }
    finally {
      busy = false;
    }
  };
  return { autoInstall, run };
}
export const signedUpdates = !!key;
