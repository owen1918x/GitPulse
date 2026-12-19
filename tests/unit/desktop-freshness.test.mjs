import { mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { archivePath } from '../../scripts/desktop/archive.mjs';
import { buildStamp, isCurrent, publishBuild, sourceDigest } from '../../scripts/desktop/freshness.mjs';

let root;
beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'gitpulse-freshness-'));
});
afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

it('按构建输入的路径及内容判断过期，忽略开发数据和依赖缓存', async () => {
  const original = sourceDigest(root);
  for (const dir of ['.local/dev-desktop', 'apps/web/node_modules', 'dist/web']) {
    await mkdir(join(root, dir), { recursive: true });
    await writeFile(join(root, dir, 'data'), 'cache');
  }
  expect(sourceDigest(root)).toBe(original);
  for (const file of ['apps/web/src/App.vue', 'apps/desktop/src/main.ts', 'apps/server/index.ts', 'packages/shared/index.ts', 'pnpm-lock.yaml', 'tooling/tsconfig/node.json']) {
    const path = join(root, file);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, 'a');
    const first = sourceDigest(root);
    expect(first).not.toBe(original);
    await writeFile(path, 'b');
    expect(sourceDigest(root)).not.toBe(first);
    await rm(path);
    expect(sourceDigest(root)).toBe(original);
  }
  await writeFile(join(root, 'apps/web/src/a.ts'), 'same');
  const first = sourceDigest(root);
  await rename(join(root, 'apps/web/src/a.ts'), join(root, 'apps/web/src/b.ts'));
  expect(sourceDigest(root)).not.toBe(first);
});

it('旧版无指纹、缺少程序、归档替换和源码变化均需要重建', async () => {
  const target = join(root, 'client');
  const executable = join(target, 'client.exe');
  const archive = archivePath(target);
  const output = { target, executable };
  await mkdir(dirname(archive), { recursive: true });
  await writeFile(executable, 'program');
  await writeFile(archive, 'original');
  expect(isCurrent(output, 'v1')).toBe(false);
  await writeFile(`${target}.sha256`, buildStamp(target, 'v1'));
  expect(isCurrent(output, 'v1')).toBe(true);
  await writeFile(`${target}.sha256`, `auto:${buildStamp(target, 'v1')}`);
  expect(isCurrent(output, 'v1')).toBe(true);
  expect(isCurrent(output, 'v2')).toBe(false);
  await writeFile(executable, 'changed');
  expect(isCurrent(output, 'v1')).toBe(false);
  await writeFile(executable, 'program');
  await writeFile(archive, 'replacement');
  expect(isCurrent(output, 'v1')).toBe(false);
  await rm(archive);
  expect(isCurrent(output, 'v1')).toBe(false);
  await writeFile(archive, 'original');
  await rm(executable);
  expect(isCurrent(output, 'v1')).toBe(false);
});

it.each([true, false])('仅轮换未经手动修改的自动构建，目录是否被修改 %s', async (modified) => {
  const target = join(root, 'app');
  const stage = join(root, 'stage');
  const build = join(stage, 'app');
  await mkdir(build, { recursive: true });
  await mkdir(target);
  const digest = 'a'.repeat(64);
  await writeFile(join(target, 'program'), 'old');
  await writeFile(`${target}.sha256`, `auto:${buildStamp(target, digest)}`);
  if (modified)
    await writeFile(join(target, 'notes'), 'keep');
  await writeFile(join(build, 'program'), 'new');
  await publishBuild({ target, root: build, stage, digest, automatic: true });
  expect(isCurrent({ target, executable: join(target, 'program') }, digest)).toBe(true);
  if (modified) {
    const { readdir } = await import('node:fs/promises');
    const saved = (await readdir(root)).find(name => name.startsWith('app.previous-'));
    expect(await readFile(join(root, saved, 'notes'), 'utf8')).toBe('keep');
  }
  else {
    expect(await readFile(join(stage, 'superseded', 'program'), 'utf8')).toBe('old');
  }
});

it('提交构建指纹失败时恢复原程序', async () => {
  const target = join(root, 'app');
  const stage = join(root, 'stage');
  const build = join(stage, 'app');
  await mkdir(build, { recursive: true });
  await mkdir(target);
  await mkdir(`${target}.sha256`);
  await writeFile(join(target, 'program'), 'old');
  await expect(publishBuild({ target, root: build, stage, digest: 'v2', automatic: false })).rejects.toThrow();
  expect(await readFile(join(target, 'program'), 'utf8')).toBe('old');
});
