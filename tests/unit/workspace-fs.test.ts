import type { Project } from '@gitpulse/shared';
import type { FastifyInstance } from 'fastify';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '@gitpulse/database';
import { saveFileSchema } from '@gitpulse/shared';
import {
  invalidateFileListCache,
  listDirectory,
  readWorkspaceFile,
  searchWorkspaceFiles,
  WorkspaceFsError,
  writeWorkspaceFile,
} from '@gitpulse/workspace-fs';
import Fastify from 'fastify';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { registerWorkspace } from '../../apps/server/src/modules/workspace/workspace.route';

let tempRoot: string;
let repoDir: string;
let outsideFile: string;

// Windows without Developer Mode cannot create file symlinks.
const canSymlink = (() => {
  const probe = mkdtempSync(join(tmpdir(), 'gitpulse-link-'));
  try {
    writeFileSync(join(probe, 'target'), '');
    symlinkSync(join(probe, 'target'), join(probe, 'link'));
    return true;
  }
  catch {
    return false;
  }
  finally {
    rmSync(probe, { recursive: true, force: true });
  }
})();

function git(...args: string[]) {
  execFileSync('git', args, {
    cwd: repoDir,
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Tester',
      GIT_AUTHOR_EMAIL: 'tester@example.com',
      GIT_COMMITTER_NAME: 'Tester',
      GIT_COMMITTER_EMAIL: 'tester@example.com',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(tempRoot, 'gitconfig-none'),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

beforeEach(() => {
  invalidateFileListCache();
  tempRoot = mkdtempSync(join(tmpdir(), 'gitpulse-wsfs-'));
  repoDir = join(tempRoot, 'repo');
  mkdirSync(join(repoDir, 'src', 'utils'), { recursive: true });
  outsideFile = join(tempRoot, 'secret.txt');
  writeFileSync(outsideFile, 'top-secret', 'utf8');

  git('init', '-b', 'main');
  writeFileSync(join(repoDir, 'README.md'), '# Demo\n\nHello\n', 'utf8');
  writeFileSync(join(repoDir, 'src', 'index.ts'), 'export const value = 1;\n', 'utf8');
  writeFileSync(join(repoDir, 'src', 'utils', 'helper.ts'), 'export function add(a: number, b: number) { return a + b; }\n', 'utf8');
  git('add', '.');
  git('commit', '-m', 'init');
});

afterEach(() => {
  invalidateFileListCache();
  rmSync(tempRoot, { recursive: true, force: true });
});

it('listDirectory 按目录优先排序并跳过 .git', async () => {
  const res = await listDirectory(repoDir, '');
  expect(res.dir).toBe('');
  expect(res.entries.some(e => e.name === '.git')).toBe(false);
  expect(res.entries[0]).toMatchObject({ name: 'src', type: 'directory', path: 'src' });
  expect(res.entries.some(e => e.name === 'README.md' && e.type === 'file')).toBe(true);
});

it('拒绝路径越界、绝对路径和 .git 内部访问', async () => {
  await expect(readWorkspaceFile(repoDir, '../secret.txt')).rejects.toMatchObject({
    code: 'FORBIDDEN_PATH',
    statusCode: 403,
  });
  await expect(readWorkspaceFile(repoDir, '.git/config')).rejects.toMatchObject({
    code: 'FORBIDDEN_PATH',
    statusCode: 403,
  });
  await expect(writeWorkspaceFile(repoDir, { path: '.git/HEAD', content: 'x' })).rejects.toMatchObject({
    code: 'FORBIDDEN_PATH',
    statusCode: 403,
  });
  await expect(writeWorkspaceFile(repoDir, { path: 'new-file.txt', content: 'phase-1-blocked' })).rejects.toMatchObject({
    code: 'FILE_NOT_FOUND',
    statusCode: 404,
  });
});

it('拒绝大小写变体与 Windows 保留写法访问 .git', async () => {
  for (const path of ['.GIT/config', '.Git', 'sub/.git/config'])
    await expect(readWorkspaceFile(repoDir, path)).rejects.toMatchObject({ code: 'FORBIDDEN_PATH', statusCode: 403 });
  if (process.platform === 'win32') {
    for (const path of ['.git./config', 'README.md:stream', 'src /index.ts'])
      await expect(readWorkspaceFile(repoDir, path)).rejects.toMatchObject({ code: 'FORBIDDEN_PATH', statusCode: 403 });
  }
});

it('拦截指向 .git 的目录链接', async () => {
  symlinkSync(join(repoDir, '.git'), join(repoDir, 'meta'), 'junction');
  await expect(readWorkspaceFile(repoDir, 'meta/config')).rejects.toMatchObject({ code: 'FORBIDDEN_PATH', statusCode: 403 });
});

it('非 UTF-8 文本只读且拒绝保存', async () => {
  writeFileSync(join(repoDir, 'gbk.txt'), Buffer.from([0xC4, 0xE3, 0xBA, 0xC3, 0x0A]));
  const loaded = await readWorkspaceFile(repoDir, 'gbk.txt');
  expect(loaded).toMatchObject({ isBinary: false, readonly: true });
  await expect(writeWorkspaceFile(repoDir, { path: 'gbk.txt', content: 'x', force: true })).rejects.toMatchObject({
    code: 'UNSUPPORTED_ENCODING',
    statusCode: 415,
  });
  expect(readFileSync(join(repoDir, 'gbk.txt'))).toEqual(Buffer.from([0xC4, 0xE3, 0xBA, 0xC3, 0x0A]));
});

it('未传行尾与 BOM 时沿用磁盘文件的格式', async () => {
  writeFileSync(join(repoDir, 'keep.txt'), Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from('a\r\nb\r\n')]));
  await writeWorkspaceFile(repoDir, { path: 'keep.txt', content: 'a\nc\n', force: true });
  expect(readFileSync(join(repoDir, 'keep.txt'))).toEqual(Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from('a\r\nc\r\n')]));
});

it('非强制保存必须带文件版本', () => {
  expect(saveFileSchema.safeParse({ path: 'README.md', content: 'x' }).success).toBe(false);
  expect(saveFileSchema.safeParse({ path: 'README.md', content: 'x', expectedMtimeMs: 1 }).success).toBe(true);
  expect(saveFileSchema.safeParse({ path: 'README.md', content: 'x', force: true }).success).toBe(true);
});

it.skipIf(!canSymlink)('拦截指向仓库外部的符号链接', async () => {
  const linkPath = join(repoDir, 'escape-link.txt');
  symlinkSync(outsideFile, linkPath);
  await expect(readWorkspaceFile(repoDir, 'escape-link.txt')).rejects.toBeInstanceOf(WorkspaceFsError);
  await expect(readWorkspaceFile(repoDir, 'escape-link.txt')).rejects.toMatchObject({
    code: 'PATH_OUTSIDE_ROOT',
    statusCode: 403,
  });
});

it('无损保留 UTF-8 BOM 与 CRLF 行尾，并拒绝写入二进制文件', async () => {
  const crlfFile = join(repoDir, 'win-bom.txt');
  const raw = Buffer.concat([Buffer.from([0xEF, 0xBB, 0xBF]), Buffer.from('line1\r\nline2\r\n', 'utf8')]);
  writeFileSync(crlfFile, raw);

  const loaded = await readWorkspaceFile(repoDir, 'win-bom.txt');
  expect(loaded.isBinary).toBe(false);
  if (loaded.isBinary)
    return;
  expect(loaded.hasUtf8Bom).toBe(true);
  expect(loaded.eol).toBe('crlf');
  expect(loaded.content).toBe('line1\nline2\n');

  await writeWorkspaceFile(repoDir, {
    path: 'win-bom.txt',
    content: 'line1\nline2-edited\n',
    expectedMtimeMs: loaded.mtimeMs,
    eol: loaded.eol,
    hasUtf8Bom: loaded.hasUtf8Bom,
  });

  const savedRaw = readFileSync(crlfFile);
  expect(savedRaw[0]).toBe(0xEF);
  expect(savedRaw[1]).toBe(0xBB);
  expect(savedRaw[2]).toBe(0xBF);
  expect(savedRaw.subarray(3).toString('utf8')).toBe('line1\r\nline2-edited\r\n');

  const binPath = join(repoDir, 'sample.bin');
  writeFileSync(binPath, Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x00, 0x01, 0x02]));
  const binMeta = await readWorkspaceFile(repoDir, 'sample.bin');
  expect(binMeta.isBinary).toBe(true);
  await expect(writeWorkspaceFile(repoDir, { path: 'sample.bin', content: 'oops' })).rejects.toMatchObject({
    code: 'BINARY_FILE_UNSUPPORTED',
    statusCode: 415,
  });
});

it('外部修改触发 409 乐观锁冲突并附带磁盘快照，支持强制覆盖', async () => {
  const loaded = await readWorkspaceFile(repoDir, 'README.md');
  expect(loaded.isBinary).toBe(false);
  if (loaded.isBinary)
    return;

  // Simulate external disk edit with bumped mtime
  writeFileSync(join(repoDir, 'README.md'), '# External Edit\n', 'utf8');
  const staleMtime = loaded.mtimeMs - 5000;

  let caught: WorkspaceFsError | undefined;
  try {
    await writeWorkspaceFile(repoDir, {
      path: 'README.md',
      content: '# My Local Draft\n',
      expectedMtimeMs: staleMtime,
    });
  }
  catch (err) {
    caught = err as WorkspaceFsError;
  }

  expect(caught).toBeInstanceOf(WorkspaceFsError);
  expect(caught?.statusCode).toBe(409);
  expect(caught?.code).toBe('EXTERNAL_CONFLICT');
  expect((caught?.details?.diskSnapshot as { content: string })?.content).toBe('# External Edit\n');

  const forced = await writeWorkspaceFile(repoDir, {
    path: 'README.md',
    content: '# My Local Draft\n',
    force: true,
  });
  expect(forced.path).toBe('README.md');
  expect(readFileSync(join(repoDir, 'README.md'), 'utf8')).toBe('# My Local Draft\n');
});

it('支持自动识别模糊搜索与 Glob 搜索', async () => {
  const fuzzy = await searchWorkspaceFiles(repoDir, 'hlp', 'auto');
  expect(fuzzy.mode).toBe('fuzzy');
  expect(fuzzy.entries[0]?.path).toBe('src/utils/helper.ts');

  const glob = await searchWorkspaceFiles(repoDir, '*.md', 'auto');
  expect(glob.mode).toBe('glob');
  expect(glob.entries.map(e => e.path)).toEqual(['README.md']);
});

it('workspace HTTP 路由校验项目存在性、返回读写结果与 409 冲突', async () => {
  const dbDir = join(tempRoot, 'db');
  const store = new Store(dbDir);
  const app: FastifyInstance = Fastify();
  const project: Project = {
    id: 'proj-1',
    name: 'Demo',
    description: '',
    upstream: '',
    start: 0,
    signature: '',
    path: repoDir,
    branch: 'main',
    latest: '',
    remote: '',
    common: '',
    refs: [],
    selected: [],
    enabled: true,
    sync: false,
    ai: false,
    deep: false,
    group: '',
    tags: '',
    color: '#0285ff',
    ignore: '',
    link: '',
    last: 0,
    error: '',
  };
  store.put('project', project.id, project);
  const reveal = vi.fn(async (_path: string) => {});
  registerWorkspace(app, { store, desktop: { reveal } } as never);

  try {
    const missing = await app.inject({ method: 'GET', url: '/api/projects/unknown/workspace/files/tree' });
    expect(missing.statusCode).toBe(404);

    const tree = await app.inject({ method: 'GET', url: '/api/projects/proj-1/workspace/files/tree' });
    expect(tree.statusCode).toBe(200);
    expect(tree.json<{ entries: { name: string }[] }>().entries.some(e => e.name === 'README.md')).toBe(true);

    const content = await app.inject({ method: 'GET', url: '/api/projects/proj-1/workspace/files/content?path=README.md' });
    expect(content.statusCode).toBe(200);
    const loaded = content.json<{ content: string, mtimeMs: number }>();
    expect(loaded.content).toContain('# Demo');

    const conflict = await app.inject({
      method: 'PUT',
      url: '/api/projects/proj-1/workspace/files/content',
      payload: { path: 'README.md', content: '# Updated\n', expectedMtimeMs: loaded.mtimeMs - 9999 },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json<{ code: string }>().code).toBe('EXTERNAL_CONFLICT');

    const saved = await app.inject({
      method: 'PUT',
      url: '/api/projects/proj-1/workspace/files/content',
      payload: { path: 'README.md', content: '# Updated\n', expectedMtimeMs: loaded.mtimeMs },
    });
    expect(saved.statusCode).toBe(200);
    expect(readFileSync(join(repoDir, 'README.md'), 'utf8')).toBe('# Updated\n');

    const shown = await app.inject({
      method: 'POST',
      url: '/api/projects/proj-1/workspace/files/reveal',
      payload: { path: 'src/utils/helper.ts' },
    });
    expect(shown.statusCode).toBe(200);
    expect(reveal).toHaveBeenCalledTimes(1);
    expect(reveal.mock.calls[0]?.[0]).toMatch(/helper\.ts$/);

    const escaped = await app.inject({
      method: 'POST',
      url: '/api/projects/proj-1/workspace/files/reveal',
      payload: { path: '../outside.txt' },
    });
    expect(escaped.statusCode).toBe(403);
    expect(reveal).toHaveBeenCalledTimes(1);

    symlinkSync(tempRoot, join(repoDir, 'outside'), 'junction');
    const linkedDiff = await app.inject({ method: 'GET', url: '/api/projects/proj-1/workspace/diff/file?path=outside/secret.txt' });
    expect(linkedDiff.statusCode).toBe(403);
    expect(linkedDiff.body).not.toContain('top-secret');
    const linkedBlame = await app.inject({ method: 'GET', url: '/api/projects/proj-1/workspace/files/blame?path=outside/secret.txt' });
    expect(linkedBlame.statusCode).toBe(403);

    const badSha = await app.inject({ method: 'GET', url: '/api/projects/proj-1/workspace/diff/summary?source=commit&commitSha=--output%3Dx' });
    expect(badSha.statusCode).toBeGreaterThanOrEqual(400);
  }
  finally {
    await app.close();
    store.db.close();
  }
});

it('非桌面环境拒绝在资源管理器中显示', async () => {
  const store = new Store(join(tempRoot, 'db-web'));
  const app: FastifyInstance = Fastify();
  store.put('project', 'proj-1', { id: 'proj-1', path: repoDir });
  registerWorkspace(app, { store } as never);
  try {
    const res = await app.inject({
      method: 'POST',
      url: '/api/projects/proj-1/workspace/files/reveal',
      payload: { path: 'README.md' },
    });
    expect(res.statusCode).toBe(400);
  }
  finally {
    await app.close();
    store.db.close();
  }
});
