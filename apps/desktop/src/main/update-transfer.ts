import type { UpdateProgress } from '../ipc/contract';
import { Buffer } from 'node:buffer';

export type NotifyProgress = (progress: UpdateProgress) => void;
export class TransferError extends Error {}

export async function readUpdate(response: Response, limit: number, notify?: NotifyProgress) {
  if (!response.ok || !response.body) {
    await response.body?.cancel().catch(() => {});
    throw new TransferError('无法获取版本文件，请检查发行版本和网络连接');
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  const length = Number(response.headers.get('content-length'));
  const total = !response.headers.has('content-encoding') && Number.isSafeInteger(length) && length > 0 ? length : undefined;
  let received = 0;
  let last = Date.now();
  try {
    if (total && total > limit)
      throw new TransferError('更新文件超出限制');
    // Avoid a second full copy of large DMGs when the server supplies the size.
    const buffer = total ? Buffer.alloc(total) : undefined;
    notify?.({ phase: 'downloading', received, total });
    for (;;) {
      const { value, done } = await reader.read();
      if (done)
        break;
      received += value.byteLength;
      if (received > limit)
        throw new TransferError('更新文件超出限制');
      if (buffer) {
        if (received > buffer.length)
          throw new TransferError('文件大小不匹配，请重新下载');
        buffer.set(value, received - value.byteLength);
      }
      else {
        chunks.push(value);
      }
      const now = Date.now();
      if (now - last >= 100) {
        last = now;
        notify?.({ phase: 'downloading', received, total });
      }
    }
    if (!received || (total && received !== total))
      throw new TransferError('文件下载不完整，请重新下载');
    notify?.({ phase: 'verifying', received, total: received });
    return buffer ?? Buffer.concat(chunks, received);
  }
  finally {
    await reader.cancel().catch(() => {});
  }
}

// Release text is untrusted metadata. Never interpret it as HTML or an asset URL.
export async function releaseNotes(version: string, request: typeof fetch) {
  try {
    const response = await request(`https://api.github.com/repos/owen1918x/GitPulse/releases/tags/v${version}`, {
      credentials: 'omit',
      redirect: 'error',
      signal: AbortSignal.timeout(6000),
    });
    const raw = await readUpdate(response, 128 * 1024);
    const release = JSON.parse(raw.toString());
    if (release.tag_name !== `v${version}` || typeof release.body !== 'string' || release.draft || release.prerelease)
      return '';
    const body: string = release.body;
    const lines = body.split(/\r?\n/);
    const start = lines.findIndex(line => line.trim() === '## 版本更新');
    if (start < 0)
      return '';
    const end = lines.findIndex((line, i) => i > start && line.startsWith('## '));
    return lines.slice(start + 1, end < 0 ? undefined : end).join('\n').trim().slice(0, 4000);
  }
  catch {
    // Notes are optional and independent of signed update verification.
    return '';
  }
}
