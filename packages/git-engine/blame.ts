import type { BlameRange, BlameResponse } from '@gitpulse/shared';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { ensureRepo, git } from './git';

const MAX_BLAME_BYTES = 2 * 1024 * 1024;
const ZERO_SHA = '0000000000000000000000000000000000000000';

export async function getFileBlame(cwd: string, relPath: string): Promise<BlameResponse> {
  await ensureRepo(cwd);
  try {
    const info = await stat(path.resolve(cwd, relPath));
    if (info.size > MAX_BLAME_BYTES)
      return { status: 'too-large', ranges: [] };
  }
  catch {
    return { status: 'untracked', ranges: [] };
  }

  try {
    await git(cwd, ['ls-files', '--error-unmatch', '--', relPath]);
  }
  catch {
    return { status: 'untracked', ranges: [] };
  }

  let output = '';
  try {
    output = await git(cwd, ['blame', '--porcelain', '--', relPath]);
  }
  catch (err) {
    if (err instanceof Error && err.message.includes('超时'))
      return { status: 'timeout', ranges: [] };
    return { status: 'untracked', ranges: [] };
  }

  const metaBySha = new Map<string, { author: string, authorEmail: string, authorTime: number, summary: string }>();
  const ranges: BlameRange[] = [];
  const lines = output.split(/\r?\n/);

  let i = 0;
  while (i < lines.length) {
    const header = lines[i++];
    if (!header)
      continue;
    const match = /^([0-9a-f]{40})\s+\d+\s+(\d+)/.exec(header);
    if (!match)
      continue;
    const sha = match[1];
    const lineNumber = Number.parseInt(match[2], 10);
    let meta = metaBySha.get(sha);
    if (!meta) {
      meta = { author: '', authorEmail: '', authorTime: 0, summary: '' };
      metaBySha.set(sha, meta);
    }
    while (i < lines.length) {
      const row = lines[i++];
      if (row.startsWith('\t'))
        break;
      if (row.startsWith('author '))
        meta.author = row.slice(7);
      else if (row.startsWith('author-mail '))
        meta.authorEmail = row.slice(12).replace(/^<|>$/g, '');
      else if (row.startsWith('author-time '))
        meta.authorTime = Number.parseInt(row.slice(12), 10) || 0;
      else if (row.startsWith('summary '))
        meta.summary = row.slice(8);
    }

    const uncommitted = sha === ZERO_SHA;
    const last = ranges[ranges.length - 1];
    if (last && last.sha === sha && last.endLine === lineNumber - 1) {
      last.endLine = lineNumber;
    }
    else {
      ranges.push({
        startLine: lineNumber,
        endLine: lineNumber,
        sha,
        shortSha: uncommitted ? '未提交' : sha.slice(0, 7),
        author: uncommitted ? '未提交' : meta.author,
        authorEmail: meta.authorEmail,
        authorTime: meta.authorTime,
        summary: uncommitted ? '本地未提交修改' : meta.summary,
        uncommitted,
      });
    }
  }

  return { status: 'success', ranges };
}
