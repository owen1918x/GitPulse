import { realpath } from 'node:fs/promises';
import path from 'node:path';

export class WorkspaceFsError extends Error {
  constructor(
    public readonly code: string,
    public readonly statusCode: number,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'WorkspaceFsError';
  }
}

const windows = process.platform === 'win32';

function forbiddenSegment(segment: string) {
  if (segment.toLowerCase() === '.git')
    return '禁止访问 .git 内部目录';
  // NTFS strips trailing dots/spaces and treats `name:stream` as an alternate data stream.
  if (windows && (segment.includes(':') || /[. ]$/.test(segment)))
    return '路径包含 Windows 不支持的文件名';
}

export function normalizeRelativePath(input: string): string {
  if (input.includes('\0'))
    throw new WorkspaceFsError('INVALID_PATH', 400, '路径包含非法空字节');
  const raw = input.replace(/\\/g, '/').trim();
  if (!raw || raw === '.' || raw === './')
    return '';
  if (/^[a-z]:/i.test(raw) || raw.startsWith('/') || raw.startsWith('//'))
    throw new WorkspaceFsError('FORBIDDEN_PATH', 403, '只允许使用项目内相对路径');

  const parts: string[] = [];
  for (const seg of raw.split('/')) {
    if (!seg || seg === '.')
      continue;
    if (seg === '..')
      throw new WorkspaceFsError('FORBIDDEN_PATH', 403, '路径不允许越出项目根目录');
    const reason = forbiddenSegment(seg);
    if (reason)
      throw new WorkspaceFsError('FORBIDDEN_PATH', 403, reason);
    parts.push(seg);
  }
  return parts.join('/');
}

function relativeInside(realRoot: string, realTarget: string) {
  const compareRoot = windows ? realRoot.toLowerCase() : realRoot;
  const compareTarget = windows ? realTarget.toLowerCase() : realTarget;
  const rel = path.relative(compareRoot, compareTarget);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)) ? rel : undefined;
}

function assertInside(realRoot: string, realTarget: string, message: string) {
  const rel = relativeInside(realRoot, realTarget);
  if (rel === undefined)
    throw new WorkspaceFsError('PATH_OUTSIDE_ROOT', 403, message);
  if (rel.split(path.sep).some(seg => seg.toLowerCase() === '.git'))
    throw new WorkspaceFsError('FORBIDDEN_PATH', 403, '禁止访问 .git 内部目录');
}

export async function resolveSafePath(
  rootPath: string,
  relativeInput: string,
  options: { mustExist?: boolean } = {},
): Promise<{ realRoot: string, absPath: string, relativePath: string }> {
  const relativePath = normalizeRelativePath(relativeInput);
  let realRoot: string;
  try {
    realRoot = await realpath(rootPath);
  }
  catch {
    throw new WorkspaceFsError('ROOT_UNAVAILABLE', 404, '项目目录不存在或无法访问');
  }

  const candidate = relativePath ? path.resolve(realRoot, relativePath) : realRoot;
  assertInside(realRoot, candidate, '路径超出项目根目录范围');

  try {
    const realTarget = await realpath(candidate);
    assertInside(realRoot, realTarget, '符号链接指向项目根目录之外');
    return { realRoot, absPath: realTarget, relativePath };
  }
  catch (err) {
    if (err instanceof WorkspaceFsError)
      throw err;
    if (options.mustExist !== false)
      throw new WorkspaceFsError('FILE_NOT_FOUND', 404, '文件或目录不存在');

    // A deleted file may still be diffed, but its nearest existing ancestor must stay inside the root.
    let ancestor = path.dirname(candidate);
    const tail: string[] = [path.basename(candidate)];
    while (ancestor && ancestor !== path.dirname(ancestor)) {
      try {
        const realAncestor = await realpath(ancestor);
        assertInside(realRoot, realAncestor, '父目录符号链接超出项目根目录');
        return {
          realRoot,
          absPath: path.resolve(realAncestor, ...tail.reverse()),
          relativePath,
        };
      }
      catch (inner) {
        if (inner instanceof WorkspaceFsError)
          throw inner;
        tail.push(path.basename(ancestor));
        ancestor = path.dirname(ancestor);
      }
    }
    throw new WorkspaceFsError('PATH_OUTSIDE_ROOT', 403, '路径校验失败');
  }
}
