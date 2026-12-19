import { Buffer } from 'node:buffer';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, existsSync, lstatSync, openSync, readdirSync, readFileSync, readlinkSync, readSync, statSync } from 'node:fs';
import { rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { updateKeyHash } from './build-identity.mjs';

const inputs = [
  'package.json',
  'pnpm-lock.yaml',
  'pnpm-workspace.yaml',
  'tsconfig.json',
  'tooling/tsconfig',
  'electron.vite.config.mjs',
  'scripts/package.mjs',
  'scripts/desktop',
  'apps/web',
  'apps/desktop',
  'apps/server',
  'packages',
];

export function sourceDigest(root = process.cwd()) {
  const hash = createHash('sha256');
  hash.update(JSON.stringify([
    process.platform,
    process.arch,
    updateKeyHash(),
    process.env.GITPULSE_PLATFORM_SIGN === 'true',
    Object.keys(process.env).filter(key => key.startsWith('VITE_')).sort().map(key => [key, process.env[key]]),
  ]));
  function visit(name) {
    const path = join(root, name);
    if (statSync(path).isDirectory()) {
      for (const file of readdirSync(path).sort()) {
        if (['node_modules', '.git', 'dist', '.DS_Store'].includes(file) || file.endsWith('.tsbuildinfo'))
          continue;
        if (name === 'apps/web' && file === 'prototype')
          continue;
        visit(`${name}/${file}`);
      }
      return;
    }
    hash.update(JSON.stringify(name));
    hash.update(createHash('sha256').update(readFileSync(path)).digest());
  }
  for (const input of inputs) {
    if (existsSync(join(root, input)))
      visit(input);
  }
  return hash.digest('hex');
}

// Include Electron itself and all runtime files. Do not follow framework symlinks.
// A bounded buffer avoids loading a whole Electron binary into memory at startup.
function runtimeDigest(target) {
  const hash = createHash('sha256');
  const buffer = Buffer.allocUnsafe(1024 * 1024);
  function visit(name) {
    const path = join(target, name);
    const stat = lstatSync(path);
    hash.update(JSON.stringify([name, stat.mode]));
    if (stat.isSymbolicLink()) {
      hash.update(JSON.stringify(readlinkSync(path)));
    }
    else if (stat.isDirectory()) {
      for (const file of readdirSync(path).sort())
        visit(`${name}/${file}`);
    }
    else if (stat.isFile()) {
      hash.update(JSON.stringify([stat.size]));
      const fd = openSync(path, 'r');
      try {
        for (let count = readSync(fd, buffer); count > 0; count = readSync(fd, buffer))
          hash.update(buffer.subarray(0, count));
      }
      finally {
        closeSync(fd);
      }
    }
    else {
      throw new Error('桌面目录存在无法识别的文件，请检查构建目录');
    }
  }
  visit('.');
  return hash.digest('hex');
}

export function buildStamp(target, digest) {
  return `${digest}:${runtimeDigest(target)}`;
}

export function isCurrent({ target, executable }, digest) {
  try {
    const stamp = readFileSync(`${target}.sha256`, 'utf8').replace(/^auto:/, '');
    return stamp.startsWith(`${digest}:`) && statSync(executable).isFile() && stamp === buildStamp(target, digest);
  }
  catch (error) {
    if (error.code === 'ENOENT')
      return false;
    throw error;
  }
}

export async function publishBuild({ root, target, stage, digest, automatic }) {
  const record = `${target}.sha256`;
  const next = join(stage, 'stamp');
  const old = `${target}.previous-${Date.now()}`;
  const exists = existsSync(target);
  const previous = automatic && exists && existsSync(record) ? readFileSync(record, 'utf8') : '';
  const stamp = buildStamp(root, digest);
  await writeFile(next, automatic ? `auto:${stamp}` : stamp);
  if (exists) {
    try {
      await rename(target, old);
    }
    catch (cause) {
      throw new Error('无法替换桌面程序，请从托盘退出 GitPulse 并检查目录权限后重试', { cause });
    }
  }
  try {
    await rename(root, target);
    try {
      await rename(next, record);
    }
    catch (error) {
      await rename(target, root);
      throw error;
    }
  }
  catch (error) {
    if (exists)
      await rename(old, target);
    throw error;
  }
  // An old marker alone cannot prove that the directory is still ours.
  const cached = /^auto:[a-f0-9]{64}:([a-f0-9]{64})$/.exec(previous);
  if (cached) {
    try {
      if (cached[1] === runtimeDigest(old))
        await rename(old, join(stage, 'superseded'));
    }
    catch {
      process.stderr.write('旧构建无法安全清理，已保留回退副本。\n');
    }
  }
}

export async function ensurePackaged() {
  const output = await import('./output.mjs');
  if (isCurrent(output, sourceDigest()))
    return;
  process.stdout.write('桌面程序缺失或已过期，正在重新构建…\n');
  execFileSync(process.execPath, ['scripts/package.mjs', '--if-needed'], { stdio: 'inherit' });
  if (!isCurrent(output, sourceDigest()))
    throw new Error('构建结果与当前源码不一致，请重新运行 pnpm start:desktop');
}
