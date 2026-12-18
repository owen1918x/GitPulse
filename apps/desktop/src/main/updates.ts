import type { UpdateAction, UpdateResult } from '../ipc/contract';
import type { Release } from './update-policy';
import type { NotifyProgress } from './update-transfer';
import { mkdtemp, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { app, net, shell } from 'electron';
import { prepareInstall } from './handoff';
import { checkDownload, verifyManifest } from './update-policy';
import { readUpdate, releaseNotes, TransferError } from './update-transfer';

declare const __UPDATE_PUBLIC_KEY__: string;
const root = 'https://github.com/owen1918x/GitPulse/releases/';
const key = __UPDATE_PUBLIC_KEY__;
async function download(path: string, max: number, notify?: NotifyProgress) {
  try {
    const response = await net.fetch(root + path, {
      credentials: 'omit',
      headers: { 'Cache-Control': 'no-store' },
      signal: AbortSignal.timeout(120000),
    });
    return await readUpdate(response, max, notify);
  }
  catch (error) {
    if (error instanceof TransferError)
      throw error;
    throw new Error('下载中断或超时，请检查网络连接后重试');
  }
}
export function updateManager(prepareUpdate: () => Promise<boolean>) {
  let candidate: Release | null = null;
  let notesRequest: Promise<string> | undefined;
  const notes = async () => {
    const current = candidate;
    if (!current)
      return '';
    notesRequest ??= releaseNotes(current.version, (url, init) => net.fetch(String(url), init));
    const result = await notesRequest;
    return current === candidate ? result : '';
  };
  let busy = false;
  const autoInstall = () => Boolean(app.isPackaged && candidate && (
    (process.platform === 'win32' && candidate.patch?.electron === process.versions.electron)
    || (process.platform === 'darwin' && process.execPath.endsWith('/GitPulse.app/Contents/MacOS/GitPulse')
      && !process.execPath.startsWith('/Volumes/') && !process.execPath.includes('/AppTranslocation/'))
  ));
  const run = async (action: UpdateAction, notify?: NotifyProgress): Promise<UpdateResult> => {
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
        notesRequest = undefined;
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
      const install = action === 'install';
      if (install && !autoInstall())
        throw new Error('请下载完整安装包');
      const asset = install && candidate.patch ? candidate.patch : candidate;
      const bytes = await download(
        `download/v${candidate.version}/${asset.file}`,
        (asset === candidate ? 350 : 100) * 1024 * 1024,
        notify,
      );
      checkDownload(bytes, asset);
      notify?.({ phase: 'preparing', received: bytes.length, total: bytes.length });
      if (install) {
        await prepareInstall(bytes, { version: candidate.version, sha256: asset.sha256 }, prepareUpdate);
        return candidate.version;
      }
      await saveInstaller(candidate.file, bytes);
      return candidate.version;
    }
    finally {
      busy = false;
    }
  };
  return { autoInstall, notes, run };
}
export const signedUpdates = !!key;

async function saveInstaller(name: string, bytes: Uint8Array) {
  const directory = await mkdtemp(join(app.getPath('downloads'), 'GitPulse-')).catch(() => {
    throw new Error('无法创建下载目录，请检查下载文件夹权限');
  });
  const file = join(directory, name);
  const partial = `${file}.part`;
  try {
    await writeFile(partial, bytes, { flag: 'wx' });
    await rename(partial, file);
  }
  catch {
    await unlink(partial).catch(() => {});
    await rmdir(directory).catch(() => {});
    throw new Error('无法保存安装包，请检查剩余空间及下载文件夹权限');
  }
  shell.showItemInFolder(file);
}
