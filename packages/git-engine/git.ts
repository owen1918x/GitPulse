import type { Commit, Project } from '@gitpulse/shared';
import { createHash } from 'node:crypto';
import { readdir, realpath, stat } from 'node:fs/promises';
import { basename, join, normalize } from 'node:path';
import { projectSchema } from '@gitpulse/shared';
import { execa } from 'execa';
import { oid } from './numstat';
import { parseBatch } from './parse-batch';

export { parseStats } from './numstat';

export const digest = (s: string) => createHash('sha256').update(s).digest('hex');

export async function git(cwd: string, args: string[], input?: string): Promise<string> {
  // Do not run repository hooks or expose the full command, remote URLs or failed input in logs.
  const outcome = await execa(
    'git',
    [
      '--no-pager',
      '--no-optional-locks',
      '-c',
      `core.hooksPath=${process.platform === 'win32' ? 'NUL' : '/dev/null'}`,
      '-c',
      'core.fsmonitor=false',
      '-c',
      'core.quotePath=false',
      '-c',
      'log.showSignature=false',
      '-c',
      'gc.auto=0',
      ...args,
    ],
    {
      cwd,
      env: {
        GIT_TERMINAL_PROMPT: '0',
        GCM_INTERACTIVE: 'Never',
        GIT_NO_REPLACE_OBJECTS: '1',
        GIT_NO_LAZY_FETCH: '1',
      },
      stdin: input === undefined ? 'ignore' : undefined,
      input,
      windowsHide: true,
      maxBuffer: 128 * 1024 * 1024,
      timeout: 120000,
      reject: false,
      stripFinalNewline: false,
    },
  );
  if (outcome.failed) {
    throw new Error(
      `Git ${args[0]} ${
        outcome.timedOut ? '超时' : outcome.isMaxBuffer ? '数据超出单批限制' : '失败'
      }`,
    );
  }
  return outcome.stdout;
}
export const gitVersion = async () => (await git(process.cwd(), ['--version'])).trim();
export async function workspace(p: Project) {
  await ensureRepo(p.path);
  return (
    await git(p.path, ['status', '--short', '--untracked-files=normal', '--ignore-submodules=all'])
  ).trimEnd();
}
export async function diff(p: Project, hash: string) {
  if (!oid.test(hash))
    throw new Error('提交哈希无效');
  await ensureRepo(p.path);
  return git(p.path, [
    'show',
    '--format=',
    '--no-ext-diff',
    '--no-textconv',
    '--find-renames',
    '--diff-merges=first-parent',
    hash,
    '--',
  ]);
}
export async function ensureRepo(path: string) {
  await stat(join(path, '.git')).catch(() => {
    throw new Error('项目已移动或目录失效');
  });
  if ((await git(path, ['rev-parse', '--show-prefix'])).trim())
    throw new Error('工作区根目录失效');
}
export const lines = (s: string) => s.split(/\r?\n/).filter(Boolean);
export function normalizeRemote(input: string) {
  // Remove embedded credentials (including scp-style user names), fragments and query strings.
  return input
    .split(/[?#]/)[0]
    .replace(/^\w+:\/\//, '')
    .replace(/^[^/]*@/, '')
    .replace(/^([^/:\\]{2,}):(?=\D)/, '$1/')
    .replace(/\\/g, '/')
    .replace(/\/$/, '')
    .replace(/\.git$/i, '');
}
export async function readRefs(path: string) {
  const list = await git(path, [
    'for-each-ref',
    '--format=%(refname)%09%(objectname)%09%(symref)',
    'refs/heads',
    'refs/remotes',
  ]);
  return new Map(
    lines(list).flatMap((row) => {
      const [name, hash, sym] = row.split('\t');
      return sym || !oid.test(hash) ? [] : [[name, hash] as const];
    }),
  );
}
async function inspect(path: string) {
  await ensureRepo(path);
  const [refs, common, branch, latest, remotes] = await Promise.all([
    readRefs(path),
    git(path, ['rev-parse', '--path-format=absolute', '--git-common-dir']),
    git(path, ['symbolic-ref', '--short', 'HEAD']).catch(() => '(detached)'),
    git(path, ['log', '-12', '--format=%aI %H', '--branches', '--remotes']),
    git(path, ['remote']),
  ]);
  const keys = lines(remotes);
  const remote = keys.length
    ? normalizeRemote(
        (
          await git(path, ['remote', 'get-url', '--', keys.includes('origin') ? 'origin' : keys[0]])
        ).trim(),
      )
    : '';
  const id = digest(process.platform === 'win32' ? path.toLowerCase() : path);
  const history = lines(latest);
  const project = projectSchema.parse({
    id,
    path,
    name: basename(path),
    branch: branch.trim(),
    latest: history[0]?.split(' ')[0] || '',
    remote,
    common: normalize(common.trim()),
    refs: [...refs.keys()],
  });
  return { ...project, recent: history.map(line => line.split(' ')[1]) };
}

export async function scan(roots: string[]): Promise<Project[]> {
  const seen = new Set<string>();
  const found: Project[] = [];
  async function walk(dir: string, root = false) {
    if (seen.has(dir))
      return;
    seen.add(dir);
    const children = await readdir(dir, { withFileTypes: true }).catch(() => {
      if (root)
        throw new Error(`无法扫描目录 ${dir}`);
      return [];
    });
    if (children.some(c => c.name === '.git')) {
      const p = await inspect(dir).catch(() => null);
      if (p)
        found.push(p);
    }
    for (const c of children) {
      if (
        !c.isDirectory()
        || c.isSymbolicLink()
        || ['.git', 'node_modules', '.pnpm', '.venv'].includes(c.name)
      ) {
        continue;
      }
      await walk(join(dir, c.name));
    }
  }
  for (const root of roots) await walk(await realpath(root), true);
  return found;
}

export async function fetchAll(p: Project, progress: (m: string) => Promise<void>) {
  const errors: string[] = [];
  if (!p.sync)
    return errors;
  for (const remote of lines(await git(p.path, ['remote']))) {
    await progress(`获取远程分支 ${remote}`);
    try {
      await git(p.path, [
        'fetch',
        '--no-tags',
        '--no-prune-tags',
        '--prune',
        '--no-write-fetch-head',
        '--no-recurse-submodules',
        '--no-auto-maintenance',
        '--refmap=',
        '--',
        remote,
        `+refs/heads/*:refs/remotes/${remote}/*`,
      ]);
    }
    catch {
      errors.push(`${remote} 同步失败，请检查网络与仓库权限`);
    }
  }
  return errors;
}

export async function readBatch(path: string, hashes: string[]): Promise<Commit[]> {
  const options = [
    'log',
    '--no-walk=unsorted',
    '--stdin',
    '--no-ext-diff',
    '--no-textconv',
    '--find-renames',
    '--root',
    '--diff-merges=first-parent',
    '--no-color',
  ];
  const input = `${hashes.join('\n')}\n`;
  const records = await parseBatch(
    await git(
      path,
      [
        ...options,
        '--numstat',
        '-z',
        '--format=GITPULSE%x00%H%x00%at%x00%an%x00%ae%x00%s%x00%P%x00',
      ],
      input,
    ),
  );
  if (records.length !== hashes.length)
    throw new Error('读取提交数量不一致');
  const eligible = records.filter(r => !r.merge && r.files.length && !r.files.some(f => f.binary));
  if (eligible.length) {
    const patches = await git(
      path,
      [...options, '--format=commit %H', '-p', '--full-index'],
      `${eligible.map(r => r.hash).join('\n')}\n`,
    );
    const ids = await git(path, ['patch-id', '--stable'], patches);
    const map = new Map(
      lines(ids).map((row) => {
        const [id, hash] = row.split(' ');
        return [hash, id];
      }),
    );
    for (const c of eligible) c.patch = map.get(c.hash) || '';
  }
  return records;
}
