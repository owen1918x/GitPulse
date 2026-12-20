import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { getDiffRefs, getDiffSummary, getFileBlame, getFileDiff } from '@gitpulse/git-engine';
import { afterEach, beforeEach, expect, it } from 'vitest';

let tempRoot: string;
let repoDir: string;
let firstSha: string;
let secondSha: string;

function git(...args: string[]): string {
  return execFileSync('git', args, {
    cwd: repoDir,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Alice',
      GIT_AUTHOR_EMAIL: 'alice@example.com',
      GIT_COMMITTER_NAME: 'Alice',
      GIT_COMMITTER_EMAIL: 'alice@example.com',
      GIT_AUTHOR_DATE: '2026-06-01T10:00:00Z',
      GIT_COMMITTER_DATE: '2026-06-01T10:00:00Z',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(tempRoot, 'gitconfig-none'),
    },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}

beforeEach(() => {
  tempRoot = mkdtempSync(join(tmpdir(), 'gitpulse-diff-blame-'));
  repoDir = join(tempRoot, 'repo');
  mkdirSync(repoDir, { recursive: true });

  git('init', '-b', 'main');
  writeFileSync(join(repoDir, 'app.ts'), 'const a = 1;\nconst b = 2;\n', 'utf8');
  git('add', '.');
  git('commit', '-m', 'initial commit');
  firstSha = git('rev-parse', 'HEAD');

  git('checkout', '-b', 'feature/editor');
  writeFileSync(join(repoDir, 'app.ts'), 'const a = 1;\nconst b = 20;\nconst c = 30;\n', 'utf8');
  git('add', '.');
  git('commit', '-m', 'update b and add c');
  secondSha = git('rev-parse', 'HEAD');
});

afterEach(() => {
  rmSync(tempRoot, { recursive: true, force: true });
});

it('getDiffRefs 与 5 种 Diff 来源均可正确解析变更汇总和单文件内容对比', async () => {
  // Stage a modification and add an unstaged modification + untracked file
  writeFileSync(join(repoDir, 'staged.ts'), 'export const s = true;\n', 'utf8');
  git('add', 'staged.ts');

  writeFileSync(join(repoDir, 'app.ts'), 'const a = 1;\nconst b = 20;\nconst c = 30;\nconst d = 40;\n', 'utf8');
  writeFileSync(join(repoDir, 'untracked.md'), '# Notes\n', 'utf8');

  const refs = await getDiffRefs(repoDir);
  expect(refs.currentBranch).toBe('feature/editor');
  expect(refs.defaultBaseBranch).toBe('main');
  expect(refs.branches).toContain('main');
  expect(refs.recentCommits.length).toBeGreaterThanOrEqual(2);

  const unstaged = await getDiffSummary(repoDir, { source: 'unstaged' });
  expect(unstaged.files.some(f => f.path === 'app.ts' && f.additions === 1)).toBe(true);
  expect(unstaged.files.some(f => f.path === 'untracked.md' && f.changeKind === 'untracked')).toBe(true);

  const staged = await getDiffSummary(repoDir, { source: 'staged' });
  expect(staged.files.some(f => f.path === 'staged.ts' && f.changeKind === 'added')).toBe(true);

  const uncommitted = await getDiffSummary(repoDir, { source: 'uncommitted' });
  expect(uncommitted.files.some(f => f.path === 'staged.ts')).toBe(true);
  expect(uncommitted.files.some(f => f.path === 'app.ts')).toBe(true);

  const branchDiff = await getDiffSummary(repoDir, { source: 'branch', baseBranch: 'main' });
  expect(branchDiff.files.some(f => f.path === 'app.ts')).toBe(true);

  const commitDiff = await getDiffSummary(repoDir, { source: 'commit', commitSha: secondSha });
  expect(commitDiff.files.some(f => f.path === 'app.ts')).toBe(true);

  const singleCommit = await getFileDiff(repoDir, 'app.ts', { source: 'commit', commitSha: firstSha });
  expect(singleCommit.oldContent).toBe('');
  expect(singleCommit.newContent).toContain('const a = 1;');

  const singleUnstaged = await getFileDiff(repoDir, 'app.ts', { source: 'unstaged' });
  expect(singleUnstaged.oldContent).toContain('const c = 30;');
  expect(singleUnstaged.newContent).toContain('const d = 40;');
}, 30000);

it('getFileBlame 合并相邻提交区间、标记未提交行并识别未追踪文件', async () => {
  // Append uncommitted line
  writeFileSync(join(repoDir, 'app.ts'), 'const a = 1;\nconst b = 20;\nconst c = 30;\nconst draft = 99;\n', 'utf8');
  writeFileSync(join(repoDir, 'brand-new.ts'), 'export {};\n', 'utf8');

  const tracked = await getFileBlame(repoDir, 'app.ts');
  expect(tracked.status).toBe('success');
  expect(tracked.ranges.length).toBeGreaterThanOrEqual(3);
  expect(tracked.ranges[0]).toMatchObject({ startLine: 1, endLine: 1, sha: firstSha, author: 'Alice', uncommitted: false });
  expect(tracked.ranges[1]).toMatchObject({ startLine: 2, endLine: 3, sha: secondSha, uncommitted: false });
  expect(tracked.ranges[2]).toMatchObject({ startLine: 4, endLine: 4, uncommitted: true });

  const untracked = await getFileBlame(repoDir, 'brand-new.ts');
  expect(untracked.status).toBe('untracked');
  expect(untracked.ranges).toEqual([]);
}, 30000);
