import type {
  ChangedFileEntry,
  DiffCommitItem,
  DiffComparisonTarget,
  DiffRefsResponse,
  DiffSummaryResponse,
  FileChangeKind,
  FileDiffResponse,
} from '@gitpulse/shared';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { WORKSPACE_LIMITS } from '@gitpulse/shared';
import { ensureRepo, git } from './git';
import { oid } from './numstat';

const SAFE_REF_RE = /^[\w./@^~-]+$/;

function assertSafeRef(ref: string, label: string) {
  if (!ref || ref.startsWith('-') || ref.includes('..') || !SAFE_REF_RE.test(ref))
    throw new Error(`${label}无效`);
}

function parseStatusChar(code: string): FileChangeKind {
  switch (code) {
    case 'A': return 'added';
    case 'D': return 'deleted';
    case 'R':
    case 'C': return 'renamed';
    case 'U': return 'unmerged';
    case '?': return 'untracked';
    default: return 'modified';
  }
}

function parseNumstatZ(output: string): Map<string, { additions: number, deletions: number, isBinary: boolean, previousPath?: string }> {
  const map = new Map<string, { additions: number, deletions: number, isBinary: boolean, previousPath?: string }>();
  const tokens = output.split('\0');
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i++];
    if (!token)
      continue;
    const parts = token.split('\t');
    if (parts.length < 3)
      continue;
    const [addRaw, delRaw, pathPart] = parts;
    const isBinary = addRaw === '-' || delRaw === '-';
    const additions = isBinary ? 0 : Number.parseInt(addRaw, 10) || 0;
    const deletions = isBinary ? 0 : Number.parseInt(delRaw, 10) || 0;
    if (pathPart === '') {
      // Rename format in -z: "add\tdel\t\0oldPath\0newPath\0"
      const oldPath = tokens[i++] || '';
      const newPath = tokens[i++] || '';
      if (newPath)
        map.set(newPath, { additions, deletions, isBinary, previousPath: oldPath || undefined });
    }
    else {
      map.set(pathPart, { additions, deletions, isBinary });
    }
  }
  return map;
}

function parseNameStatusZ(output: string): Array<{ path: string, previousPath?: string, changeKind: FileChangeKind }> {
  const results: Array<{ path: string, previousPath?: string, changeKind: FileChangeKind }> = [];
  const tokens = output.split('\0');
  let i = 0;
  while (i < tokens.length) {
    const status = tokens[i++];
    if (!status)
      continue;
    const kind = parseStatusChar(status[0]);
    if (status[0] === 'R' || status[0] === 'C') {
      const oldPath = tokens[i++] || '';
      const newPath = tokens[i++] || '';
      if (newPath)
        results.push({ path: newPath, previousPath: oldPath || undefined, changeKind: 'renamed' });
    }
    else {
      const filePath = tokens[i++] || '';
      if (filePath)
        results.push({ path: filePath, changeKind: kind });
    }
  }
  return results;
}

async function readGitBlob(cwd: string, revSpec: string): Promise<string | null> {
  try {
    const out = await git(cwd, ['show', revSpec]);
    return out.replace(/\r\n/g, '\n');
  }
  catch {
    return null;
  }
}

async function readDiskText(cwd: string, relPath: string): Promise<{ content: string | null, isBinary: boolean, tooLarge: boolean }> {
  try {
    const file = path.resolve(cwd, relPath);
    if ((await stat(file)).size > WORKSPACE_LIMITS.MAX_DIFF_BYTES)
      return { content: null, isBinary: false, tooLarge: true };
    const buf = await readFile(file);
    const sampleLen = Math.min(buf.length, WORKSPACE_LIMITS.BINARY_SNIFF_BYTES);
    for (let i = 0; i < sampleLen; i++) {
      if (buf[i] === 0)
        return { content: null, isBinary: true, tooLarge: false };
    }
    const text = buf.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
    return { content: text, isBinary: false, tooLarge: false };
  }
  catch {
    return { content: null, isBinary: false, tooLarge: false };
  }
}

export async function getDiffRefs(cwd: string): Promise<DiffRefsResponse> {
  await ensureRepo(cwd);
  const [currentRaw, branchesRaw, logRaw] = await Promise.all([
    git(cwd, ['symbolic-ref', '--short', 'HEAD']).catch(() => '(detached)'),
    git(cwd, ['for-each-ref', '--format=%(refname:short)', 'refs/heads', 'refs/remotes']).catch(() => ''),
    git(cwd, ['log', '-30', '--format=%H%x1f%h%x1f%s%x1f%an%x1f%aI']).catch(() => ''),
  ]);
  const currentBranch = currentRaw.trim();
  const branches = [...new Set(branchesRaw.split(/\r?\n/).map(s => s.trim()).filter(Boolean))];
  const defaultBaseBranch = ['main', 'master', 'origin/main', 'origin/master'].find(
    b => branches.includes(b) && b !== currentBranch,
  ) ?? branches.find(b => b !== currentBranch) ?? currentBranch;

  const recentCommits: DiffCommitItem[] = logRaw
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [sha = '', shortSha = '', subject = '', author = '', date = ''] = line.split('\x1F');
      return { sha, shortSha, subject, author, date };
    })
    .filter(c => oid.test(c.sha));

  return { currentBranch, defaultBaseBranch, branches, recentCommits };
}

async function resolveMergeBase(cwd: string, baseBranch: string): Promise<string> {
  assertSafeRef(baseBranch, '基准分支');
  const out = await git(cwd, ['merge-base', baseBranch, 'HEAD']).catch(() => '');
  const trimmed = out.trim();
  if (oid.test(trimmed))
    return trimmed;
  return baseBranch;
}

export async function getDiffSummary(cwd: string, target: DiffComparisonTarget): Promise<DiffSummaryResponse> {
  await ensureRepo(cwd);
  const filesMap = new Map<string, ChangedFileEntry>();

  const attachStats = (
    items: Array<{ path: string, previousPath?: string, changeKind: FileChangeKind }>,
    statsMap: Map<string, { additions: number, deletions: number, isBinary: boolean, previousPath?: string }>,
  ) => {
    for (const item of items) {
      const st = statsMap.get(item.path);
      filesMap.set(item.path, {
        path: item.path,
        previousPath: item.previousPath ?? st?.previousPath,
        changeKind: item.changeKind,
        additions: st?.additions ?? 0,
        deletions: st?.deletions ?? 0,
        isBinary: st?.isBinary ?? false,
      });
    }
  };

  if (target.source === 'unstaged') {
    const [nsRaw, numRaw, untrackedRaw] = await Promise.all([
      git(cwd, ['diff', '--name-status', '-z', '-M']).catch(() => ''),
      git(cwd, ['diff', '--numstat', '-z', '-M']).catch(() => ''),
      git(cwd, ['ls-files', '-z', '--others', '--exclude-standard']).catch(() => ''),
    ]);
    attachStats(parseNameStatusZ(nsRaw), parseNumstatZ(numRaw));
    for (const u of untrackedRaw.split('\0').filter(Boolean)) {
      if (!filesMap.has(u)) {
        filesMap.set(u, { path: u, changeKind: 'untracked', additions: 0, deletions: 0, isBinary: false });
      }
    }
  }
  else if (target.source === 'staged') {
    const [nsRaw, numRaw] = await Promise.all([
      git(cwd, ['diff', '--cached', '--name-status', '-z', '-M']).catch(() => ''),
      git(cwd, ['diff', '--cached', '--numstat', '-z', '-M']).catch(() => ''),
    ]);
    attachStats(parseNameStatusZ(nsRaw), parseNumstatZ(numRaw));
  }
  else if (target.source === 'uncommitted') {
    const [nsRaw, numRaw, untrackedRaw] = await Promise.all([
      git(cwd, ['diff', 'HEAD', '--name-status', '-z', '-M']).catch(() => ''),
      git(cwd, ['diff', 'HEAD', '--numstat', '-z', '-M']).catch(() => ''),
      git(cwd, ['ls-files', '-z', '--others', '--exclude-standard']).catch(() => ''),
    ]);
    attachStats(parseNameStatusZ(nsRaw), parseNumstatZ(numRaw));
    for (const u of untrackedRaw.split('\0').filter(Boolean)) {
      if (!filesMap.has(u)) {
        filesMap.set(u, { path: u, changeKind: 'untracked', additions: 0, deletions: 0, isBinary: false });
      }
    }
  }
  else if (target.source === 'branch') {
    const base = await resolveMergeBase(cwd, target.baseBranch || 'HEAD');
    const [nsRaw, numRaw, untrackedRaw] = await Promise.all([
      git(cwd, ['diff', base, '--name-status', '-z', '-M']).catch(() => ''),
      git(cwd, ['diff', base, '--numstat', '-z', '-M']).catch(() => ''),
      git(cwd, ['ls-files', '-z', '--others', '--exclude-standard']).catch(() => ''),
    ]);
    attachStats(parseNameStatusZ(nsRaw), parseNumstatZ(numRaw));
    for (const u of untrackedRaw.split('\0').filter(Boolean)) {
      if (!filesMap.has(u)) {
        filesMap.set(u, { path: u, changeKind: 'untracked', additions: 0, deletions: 0, isBinary: false });
      }
    }
  }
  else if (target.source === 'commit') {
    const sha = target.commitSha || '';
    if (!oid.test(sha))
      throw new Error('提交哈希无效');
    const [nsRaw, numRaw] = await Promise.all([
      git(cwd, ['show', '--format=', '--name-status', '-z', '-M', '--diff-merges=first-parent', sha]).catch(() => ''),
      git(cwd, ['show', '--format=', '--numstat', '-z', '-M', '--diff-merges=first-parent', sha]).catch(() => ''),
    ]);
    attachStats(parseNameStatusZ(nsRaw), parseNumstatZ(numRaw));
  }

  const all = [...filesMap.values()].sort((a, b) => a.path.localeCompare(b.path));
  const truncated = all.length > 1000;
  const files = truncated ? all.slice(0, 1000) : all;
  let totalAdditions = 0;
  let totalDeletions = 0;
  for (const f of files) {
    totalAdditions += f.additions;
    totalDeletions += f.deletions;
  }
  return { target, files, totalAdditions, totalDeletions, truncated };
}

export async function getFileDiff(
  cwd: string,
  relPath: string,
  target: DiffComparisonTarget,
): Promise<FileDiffResponse> {
  await ensureRepo(cwd);
  const summary = await getDiffSummary(cwd, target);
  const entry = summary.files.find(f => f.path === relPath);
  const oldPath = entry?.previousPath ?? relPath;
  const changeKind = entry?.changeKind ?? 'unchanged';

  if (entry?.isBinary) {
    return { path: relPath, previousPath: entry.previousPath, changeKind, isBinary: true, oldContent: null, newContent: null };
  }

  let oldContent: string | null = null;
  let newContent: string | null = null;

  if (target.source === 'unstaged') {
    oldContent = changeKind === 'untracked' ? '' : await readGitBlob(cwd, `:0:${oldPath}`);
    const disk = await readDiskText(cwd, relPath);
    if (disk.tooLarge)
      return { path: relPath, changeKind, isBinary: false, diffTooLarge: true, oldContent: null, newContent: null };
    if (disk.isBinary)
      return { path: relPath, changeKind, isBinary: true, oldContent: null, newContent: null };
    newContent = disk.content;
  }
  else if (target.source === 'staged') {
    oldContent = changeKind === 'added' ? '' : await readGitBlob(cwd, `HEAD:${oldPath}`);
    newContent = changeKind === 'deleted' ? '' : await readGitBlob(cwd, `:0:${relPath}`);
  }
  else if (target.source === 'uncommitted') {
    oldContent = changeKind === 'added' || changeKind === 'untracked' ? '' : await readGitBlob(cwd, `HEAD:${oldPath}`);
    const disk = await readDiskText(cwd, relPath);
    if (disk.tooLarge)
      return { path: relPath, changeKind, isBinary: false, diffTooLarge: true, oldContent: null, newContent: null };
    if (disk.isBinary)
      return { path: relPath, changeKind, isBinary: true, oldContent: null, newContent: null };
    newContent = disk.content;
  }
  else if (target.source === 'branch') {
    const base = await resolveMergeBase(cwd, target.baseBranch || 'HEAD');
    oldContent = changeKind === 'added' || changeKind === 'untracked' ? '' : await readGitBlob(cwd, `${base}:${oldPath}`);
    const disk = await readDiskText(cwd, relPath);
    if (disk.tooLarge)
      return { path: relPath, changeKind, isBinary: false, diffTooLarge: true, oldContent: null, newContent: null };
    if (disk.isBinary)
      return { path: relPath, changeKind, isBinary: true, oldContent: null, newContent: null };
    newContent = disk.content;
  }
  else if (target.source === 'commit') {
    const sha = target.commitSha || '';
    if (!oid.test(sha))
      throw new Error('提交哈希无效');
    oldContent = changeKind === 'added' ? '' : await readGitBlob(cwd, `${sha}^1:${oldPath}`);
    newContent = changeKind === 'deleted' ? '' : await readGitBlob(cwd, `${sha}:${relPath}`);
  }

  if (
    (oldContent && oldContent.length > WORKSPACE_LIMITS.MAX_DIFF_BYTES)
    || (newContent && newContent.length > WORKSPACE_LIMITS.MAX_DIFF_BYTES)
  ) {
    return { path: relPath, changeKind, isBinary: false, diffTooLarge: true, oldContent: null, newContent: null };
  }

  return {
    path: relPath,
    previousPath: entry?.previousPath,
    changeKind,
    isBinary: false,
    oldContent,
    newContent,
  };
}
