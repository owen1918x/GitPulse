import type {
  FileContentResponse,
  SaveFileRequest,
  SaveFileResponse,
  TextFilePayload,
} from '@gitpulse/shared';
import { randomUUID } from 'node:crypto';
import { access, chmod, constants, open, readFile, rename, stat, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { WORKSPACE_LIMITS } from '@gitpulse/shared';
import { resolveSafePath, WorkspaceFsError } from './path-guard';

const MEDIA_MIME_BY_EXT: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function guessMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return MEDIA_MIME_BY_EXT[ext] ?? 'application/octet-stream';
}

export function isBinaryBuffer(sample: Buffer): boolean {
  if (sample.length === 0)
    return false;
  let suspicious = 0;
  for (let i = 0; i < sample.length; i++) {
    const byte = sample[i];
    if (byte === 0)
      return true;
    if (byte < 7 || (byte > 14 && byte < 32))
      suspicious++;
  }
  return suspicious / sample.length > 0.3;
}

function detectEol(text: string): 'lf' | 'crlf' {
  let crlf = 0;
  let lf = 0;
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) {
      if (i > 0 && text.charCodeAt(i - 1) === 13)
        crlf++;
      else
        lf++;
    }
  }
  return crlf > lf ? 'crlf' : 'lf';
}

const strictUtf8 = new TextDecoder('utf-8', { fatal: true });

function decodeText(raw: Buffer) {
  const hasUtf8Bom = raw.length >= 3 && raw[0] === 0xEF && raw[1] === 0xBB && raw[2] === 0xBF;
  const body = hasUtf8Bom ? raw.subarray(3) : raw;
  let decoded: string;
  let utf8 = true;
  try {
    decoded = strictUtf8.decode(body);
  }
  catch {
    utf8 = false;
    decoded = body.toString('utf8');
  }
  return { decoded, hasUtf8Bom, utf8, eol: detectEol(decoded) };
}

async function sniffBinary(absPath: string, size: number) {
  const sniffLen = Math.min(size, WORKSPACE_LIMITS.BINARY_SNIFF_BYTES);
  if (!sniffLen)
    return false;
  const sniffBuf = Buffer.alloc(sniffLen);
  const fh = await open(absPath, 'r');
  try {
    await fh.read(sniffBuf, 0, sniffLen, 0);
  }
  finally {
    await fh.close();
  }
  return isBinaryBuffer(sniffBuf);
}

export async function readWorkspaceFile(
  rootPath: string,
  relativeInput: string,
): Promise<FileContentResponse> {
  const { absPath, relativePath } = await resolveSafePath(rootPath, relativeInput, { mustExist: true });
  const info = await stat(absPath);
  if (!info.isFile())
    throw new WorkspaceFsError('NOT_FILE', 400, '目标路径不是文件');

  const mimeType = guessMimeType(absPath);
  const ext = path.extname(absPath).toLowerCase();
  const forceBinary = ext !== '.svg' && ext in MEDIA_MIME_BY_EXT;

  if (forceBinary) {
    return {
      path: relativePath,
      sizeBytes: info.size,
      mtimeMs: info.mtimeMs,
      mimeType,
      isBinary: true,
    };
  }

  if (await sniffBinary(absPath, info.size)) {
    return {
      path: relativePath,
      sizeBytes: info.size,
      mtimeMs: info.mtimeMs,
      mimeType,
      isBinary: true,
    };
  }

  if (info.size > WORKSPACE_LIMITS.MAX_TEXT_LOAD_BYTES)
    throw new WorkspaceFsError('FILE_TOO_LARGE', 413, '文件超过 20 MB，暂不支持文本加载');

  const { decoded, hasUtf8Bom, utf8, eol } = decodeText(await readFile(absPath));
  const content = decoded.replace(/\r\n/g, '\n');

  let writable = utf8 && info.size <= WORKSPACE_LIMITS.READONLY_THRESHOLD_BYTES;
  if (writable) {
    try {
      await access(absPath, constants.W_OK);
    }
    catch {
      writable = false;
    }
  }

  return {
    path: relativePath,
    content,
    sizeBytes: info.size,
    mtimeMs: info.mtimeMs,
    readonly: !writable,
    hasUtf8Bom,
    eol,
    isBinary: false,
  };
}

export async function writeWorkspaceFile(
  rootPath: string,
  req: SaveFileRequest,
): Promise<SaveFileResponse> {
  const { absPath, relativePath } = await resolveSafePath(rootPath, req.path, { mustExist: true });
  const info = await stat(absPath);
  if (!info.isFile())
    throw new WorkspaceFsError('NOT_FILE', 400, '目标路径不是文件');
  if (await sniffBinary(absPath, info.size))
    throw new WorkspaceFsError('BINARY_FILE_UNSUPPORTED', 415, '二进制文件不支持文本写入');
  if (info.size > WORKSPACE_LIMITS.READONLY_THRESHOLD_BYTES)
    throw new WorkspaceFsError('READONLY_FILE', 403, '文件超过 10 MB，只能查看');
  try {
    await access(absPath, constants.W_OK);
  }
  catch {
    throw new WorkspaceFsError('READONLY_FILE', 403, '文件没有写入权限，只能查看');
  }
  const disk = decodeText(await readFile(absPath));
  if (!disk.utf8)
    throw new WorkspaceFsError('UNSUPPORTED_ENCODING', 415, '仅支持编辑 UTF-8 编码的文本文件');

  if (!req.force && (req.expectedMtimeMs === undefined || Math.abs(info.mtimeMs - req.expectedMtimeMs) > 1)) {
    const snapshot = await readWorkspaceFile(rootPath, relativePath);
    throw new WorkspaceFsError('EXTERNAL_CONFLICT', 409, '文件已被外部修改，请先对比冲突', {
      diskSnapshot: snapshot.isBinary ? undefined : (snapshot satisfies TextFilePayload),
    });
  }

  const normalized = req.content.replace(/\r\n/g, '\n');
  const restored = (req.eol ?? disk.eol) === 'crlf' ? normalized.replace(/\n/g, '\r\n') : normalized;
  const textBuf = Buffer.from(restored, 'utf8');
  const outBuf = (req.hasUtf8Bom ?? disk.hasUtf8Bom) ? Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), textBuf]) : textBuf;

  if (outBuf.byteLength > WORKSPACE_LIMITS.MAX_WRITE_BYTES)
    throw new WorkspaceFsError('FILE_TOO_LARGE', 413, '保存内容超过 10 MB 限制');

  const tmpPath = path.join(path.dirname(absPath), `.gitpulse-tmp-${randomUUID()}`);
  try {
    await writeFile(tmpPath, outBuf);
    await chmod(tmpPath, info.mode);
    await rename(tmpPath, absPath);
  }
  catch (err) {
    await unlink(tmpPath).catch(() => {});
    throw err;
  }

  const after = await stat(absPath);
  return {
    path: relativePath,
    sizeBytes: after.size,
    mtimeMs: after.mtimeMs,
  };
}

export async function readRawMediaFile(
  rootPath: string,
  relativeInput: string,
): Promise<{ bytes: Buffer, mimeType: string, isSvg: boolean }> {
  const { absPath } = await resolveSafePath(rootPath, relativeInput, { mustExist: true });
  const ext = path.extname(absPath).toLowerCase();
  const mimeType = MEDIA_MIME_BY_EXT[ext];
  if (!mimeType)
    throw new WorkspaceFsError('UNSUPPORTED_MEDIA', 415, '不支持的原始媒体文件类型');
  const info = await stat(absPath);
  if (!info.isFile())
    throw new WorkspaceFsError('NOT_FILE', 400, '目标路径不是文件');
  if (info.size > WORKSPACE_LIMITS.MAX_RAW_MEDIA_BYTES)
    throw new WorkspaceFsError('FILE_TOO_LARGE', 413, '媒体文件超过 25 MB 上限');
  const bytes = await readFile(absPath);
  return { bytes, mimeType, isSvg: ext === '.svg' };
}
