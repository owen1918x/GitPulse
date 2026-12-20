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

// Only retire a backup we recorded ourselves and whose contents still match.
async function rotateBackup(target, stage, timestamp, previous) {
  const old = `${target}.previous-${timestamp}`;
  const stamp = /^(?<automatic>auto:)?[a-f0-9]{64}:(?<digest>[a-f0-9]{64})$/.exec(previous)?.groups;
  if (!stamp || runtimeDigest(old) !== stamp.digest) {
    process.stderr.write('旧程序缺少有效指纹或内容已变更，已单独保留。\n');
    return;
  }
  if (stamp.automatic) {
    await rename(old, join(stage, 'superseded'));
    return;
  }

  const record = `${target}.rollback`;
  const info = lstatSync(record, { throwIfNoEntry: false });
  if (info && !info.isFile())
    throw new Error('回退记录不是普通文件');
  const entries = info ? readFileSync(record, 'utf8').split('\n') : [];
  const retained = [`${timestamp}:${stamp.digest}`];
  for (const entry of entries) {
    const prior = /^(?<time>\d{13}):(?<digest>[a-f0-9]{64})$/.exec(entry)?.groups;
    if (!prior || prior.time === timestamp)
      continue;
    const backup = `${target}.previous-${prior.time}`;
    try {
      if (!lstatSync(backup, { throwIfNoEntry: false }))
        continue;
      if (runtimeDigest(backup) !== prior.digest) {
        process.stderr.write('回退副本内容已变更，已单独保留。\n');
        continue;
      }
      await rename(backup, join(stage, `superseded-${prior.time}`));
    }
    catch {
      retained.push(entry);
      process.stderr.write('旧回退副本暂时无法清理，下次轮换时重试。\n');
    }
  }
  const next = join(stage, 'rollback');
  await writeFile(next, retained.join('\n'));
  await rename(next, record);
}

export async function publishBuild({ root, target, stage, digest, automatic }) {
  const record = `${target}.sha256`;
  const next = join(stage, 'stamp');
  let time = Date.now();
  while (existsSync(`${target}.previous-${time}`))
    time++;
  const old = `${target}.previous-${time}`;
  const exists = existsSync(target);
  const previous = exists && existsSync(record) && lstatSync(record).isFile() ? readFileSync(record, 'utf8') : '';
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
  if (exists) {
    try {
      await rotateBackup(target, stage, String(time), previous);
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
