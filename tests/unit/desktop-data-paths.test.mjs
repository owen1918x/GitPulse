import { mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { checkDataPaths } from '../../scripts/desktop/data-paths.mjs';

const roots = [];
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'gitpulse-path-'));
  roots.push(root);
  return root;
}
afterEach(() => {
  for (const path of roots.splice(0)) rmSync(path, { recursive: true, force: true });
});

it('正式版拒绝开发库与配置目录，包括未创建的子目录和目录链接', () => {
  const root = fixture();
  const dev = join(root, '.local/dev-desktop');
  const web = join(root, '.local/dev-web');
  const real = join(root, 'prod');
  const link = join(root, 'alias');
  mkdirSync(dev, { recursive: true });
  symlinkSync(dev, link, 'junction');
  for (const dir of [dev, link, web, join(link, 'nested')]) {
    expect(() => checkDataPaths(false, [], dir, root)).toThrow(/开发目录/);
    expect(() => checkDataPaths(false, [`--user-data-dir=${join(dir, 'profile')}`], real, root)).toThrow(/开发目录/);
  }
  expect(() => checkDataPaths(false, [], `${dev}-backup`, root)).not.toThrow();
});

it('开发版禁止覆盖 profile 和将开发目录链接至正式库', () => {
  const root = fixture();
  const local = join(root, '.local');
  const prod = join(root, 'prod');
  mkdirSync(local);
  mkdirSync(prod);
  expect(() => checkDataPaths(true, [`--user-data-dir=${prod}`], prod, root)).toThrow(/独立/);
  symlinkSync(prod, join(local, 'dev-desktop'), 'junction');
  expect(() => checkDataPaths(true, [], prod, root)).toThrow(/链接/);
});
