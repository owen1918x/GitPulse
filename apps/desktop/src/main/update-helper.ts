// Bundled independently and run by Electron in Node mode, outside app.asar.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { copyFile, link, mkdir, mkdtemp, readdir, readFile, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';

import { exchangeMacBundle, prepareMacBundle } from './mac-update';

export interface Handoff {
  parent: number
  version: string
  sha256: string
  profile: string
  stage: string
}

// Replace the archive as one file, without Electron virtual filesystem translation.
process.noAsar = true;
const mac = process.platform === 'darwin';
const exe = mac ? realpathSync.native(process.execPath) : process.execPath;
const bundle = join(dirname(exe), '../..');
const archive = join(dirname(exe), 'resources', 'app.asar');
delete process.env.ELECTRON_RUN_AS_NODE;

async function replace(source: string) {
  for (let i = 0; ; i++) {
    try {
      await rename(source, archive);
      return;
    }
    catch (e) {
      if (i >= 60)
        throw e;
      await delay(200);
    }
  }
}

async function probe(version: string, binary = exe) {
  const dir = await mkdtemp(join(tmpdir(), 'gitpulse-desktop-update-'));
  try {
    const child = spawn(binary, ['--smoke-test', '--update-probe'], {
      cwd: dir,
      env: { ...process.env, GITPULSE_HOME: dir },
      stdio: 'ignore',
      timeout: 45000,
      // An unresponsive isolated probe must never block rollback.
      killSignal: 'SIGKILL',
      windowsHide: true,
    });
    const code = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', resolve);
    });
    if (code !== 0)
      return false;
    const result = JSON.parse(await readFile(join(dir, 'desktop-test.json'), 'utf8'));
    return result.ok === true && result.version === version;
  }
  finally {
    await rm(dir, { recursive: true, force: true, maxRetries: 5 }).catch(() => {});
  }
}

// A power loss on either side of the rename leaves a bootable archive.
// Use only runtime binaries and locales, never copy arbitrary installation contents.
async function preflight(stage: string, version: string, next: string) {
  const dir = join(stage, 'preflight');
  await mkdir(join(dir, 'resources'), { recursive: true });
  await mkdir(join(dir, 'locales'));
  for (const folder of ['', 'locales']) {
    const source = join(dirname(exe), folder);
    for (const file of await readdir(source, { withFileTypes: true })) {
      if (!file.isFile() || (file.name !== basename(exe) && !/\.(?:dll|dat|bin|pak)$/.test(file.name)))
        continue;
      const from = join(source, file.name);
      const to = join(dir, folder, file.name);
      await link(from, to).catch(() => copyFile(from, to));
    }
  }
  await copyFile(next, join(dir, 'resources', 'app.asar'));
  if (!await probe(version, join(dir, basename(exe))))
    throw new Error('Preflight failed');
}

function valid(value: unknown): value is Handoff {
  if (!value || typeof value !== 'object')
    return false;
  const { stage, profile, parent, version, sha256 } = value as Partial<Handoff>;
  return typeof parent === 'number' && Number.isSafeInteger(parent) && parent > 0
    && typeof version === 'string' && /^\d+\.\d+\.\d+$/.test(version)
    && typeof sha256 === 'string' && /^[a-f0-9]{64}$/.test(sha256)
    && typeof profile === 'string' && isAbsolute(profile)
    && typeof stage === 'string' && dirname(stage) === dirname(mac ? bundle : archive)
    && (mac ? /^GitPulse-Recovery-[a-zA-Z0-9]{6}$/ : /^\.gitpulse-[a-zA-Z0-9]{6}$/).test(basename(stage));
}

async function install({ stage, profile, sha256, version, parent }: Handoff) {
  const next = join(stage, 'next.bin');
  const candidate = join(stage, 'preflight', 'GitPulse.app');
  const backup = join(stage, 'previous.bin');
  const status = join(profile, 'last-update');
  let swapped = false;
  let result = 'failed';
  // Wait for the old executable to release the archive and the single instance lock.
  for (let n = 0; ; n++) {
    try {
      process.kill(parent, 0);
    }
    catch { break; }
    if (n > 150)
      return;
    await delay(100);
  }
  try {
    if (createHash('sha256').update(await readFile(next)).digest('hex') !== sha256)
      throw new Error('Invalid archive');
    if (mac) {
      await prepareMacBundle(bundle, next, candidate, version);
      if (!await probe(version, join(candidate, 'Contents/MacOS/GitPulse')))
        throw new Error('Preflight failed');
      // Keep a visible recovery copy and a failure marker across unexpected shutdowns.
      await writeFile(join(stage, 'README.txt'), '若应用更新中断，请退出 GitPulse，核对 preflight/GitPulse.app 的版本。此目录可能包含上一个版本，请在确认新版正常运行后再移除。');
      await writeFile(status, 'failed');
      exchangeMacBundle(bundle, candidate, false);
    }
    else {
      await preflight(stage, version, next);
      if (createHash('sha256').update(await readFile(next)).digest('hex') !== sha256)
        throw new Error('Archive changed');
      await copyFile(archive, backup);
      await replace(next);
    }
    swapped = true;
    if (!(await probe(version)))
      throw new Error('Probe failed');
    result = 'installed';
  }
  catch {
    if (swapped) {
      // Never delete the backup if restoring it fails.
      if (mac) {
        try {
          exchangeMacBundle(bundle, candidate, true);
        }
        catch {
          // The old app is still intact. Reveal it and leave the recovery directory in place.
          spawn('/usr/bin/open', ['-R', candidate], { stdio: 'ignore' });
          return;
        }
      }
      else {
        await replace(backup);
      }
      result = 'rolled-back';
    }
  }
  await writeFile(status, result).catch(() => {});
  await rm(stage, { recursive: true, force: true, maxRetries: 3 }).catch(() => {});
  const child = spawn(exe, [`--user-data-dir=${profile}`], {
    cwd: dirname(exe),
    detached: true,
    stdio: 'ignore',
  });
  child.unref();
}

process.once('message', async (message: unknown) => {
  process.disconnect?.();
  if (valid(message) && await realpath(message.stage) === message.stage)
    await install(message);
});
process.send?.('ready');
