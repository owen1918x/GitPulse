import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { Arch, build, Platform } from 'electron-builder';
import { buildApplication } from './desktop/build.mjs';
import { checkArchive } from './desktop/check-package.mjs';
import { isCurrent, publishBuild, sourceDigest } from './desktop/freshness.mjs';
import { createIcon } from './desktop/icon.mjs';
import { executable, mac, outputDir, target } from './desktop/output.mjs';

async function distribute(stage, dir, digest) {
  const require = createRequire(import.meta.url);
  const webDir = join(stage, 'web');
  const vite = join(dirname(require.resolve('vite/package.json')), 'bin/vite.js');
  execFileSync(process.execPath, [vite, 'build', '--outDir', webDir], {
    cwd: resolve('apps/web'),
    env: { ...process.env, NODE_ENV: 'production' },
    stdio: 'inherit',
  });
  await buildApplication(dir, { webDir });
  const output = join(stage, 'bundled');
  const signing = process.env.GITPULSE_PLATFORM_SIGN === 'true';
  const platform = mac ? Platform.MAC : Platform.WINDOWS;
  const arch = Arch[process.arch];
  let root;
  await build({
    projectDir: dir,
    publish: 'never',
    targets: platform.createTarget('dir', arch),
    config: {
      appId: 'local.gitpulse.desktop',
      productName: 'GitPulse',
      executableName: mac ? 'GitPulse' : 'git-statistics',
      directories: { output },
      npmRebuild: false,
      asar: true,
      files: [
        'main.mjs',
        'git-worker.mjs',
        'service-worker.mjs',
        'preload.cjs',
        'web/**/*',
        '!**/node_modules/**/*',
      ],
      electronVersion: require('electron/package.json').version,
      electronDist: mac ? resolve(dirname(require('electron')), '../../..') : dirname(require('electron')),
      icon: await createIcon(stage, mac),
      win: { signExecutable: signing },
      forceCodeSigning: signing,
      mac: signing ? { hardenedRuntime: true, notarize: true } : { identity: null },
      afterPack: (context) => {
        root = mac ? join(context.appOutDir, 'GitPulse.app') : context.appOutDir;
        if (mac) {
          execFileSync('/usr/bin/xcrun', [
            'clang',
            '-Os',
            '-Wall',
            '-Werror',
            '-arch',
            process.arch === 'arm64' ? 'arm64' : 'x86_64',
            '-mmacosx-version-min=12.0',
            resolve('apps/desktop/native/swap.c'),
            '-o',
            join(root, 'Contents/MacOS/gitpulse-swap'),
          ], { stdio: 'inherit' });
        }
      },
    },
  });
  if (!root)
    throw new Error('未生成桌面运行目录');
  checkArchive(join(root, mac ? 'Contents/Resources' : 'resources', 'app.asar'));
  if (mac && !signing)
    execFileSync('codesign', ['--force', '--deep', '--sign', '-', root], { stdio: 'inherit' });
  if (sourceDigest() !== digest)
    throw new Error('构建期间源码已变化，已保留旧版，请重试');
  await publishBuild({ root, target, stage, digest, automatic: process.argv.includes('--if-needed') });
  process.stdout.write(`GitPulse ${target}\n`);
}
async function packageDesktop() {
  const digest = sourceDigest();
  if (process.argv.includes('--if-needed') && isCurrent({ target, executable }, digest))
    return;
  const stage = await mkdtemp(join(outputDir, '.desktop-'));
  try {
    // Prevent builder from inheriting workspace dependencies.
    const temp = await mkdtemp(join(tmpdir(), 'gitpulse-build-'));
    try {
      await distribute(stage, join(temp, 'application'), digest);
    }
    finally {
      await rm(temp, { recursive: true, force: true, maxRetries: 4 });
    }
  }
  finally {
    await rm(stage, { recursive: true, force: true, maxRetries: 4 });
  }
}

// The OS releases SQLite locks even when the build process is interrupted.
await mkdir(outputDir, { recursive: true });
const lock = new DatabaseSync(join(outputDir, '.desktop-build.sqlite'));
try {
  lock.exec('PRAGMA busy_timeout=120000; BEGIN EXCLUSIVE');
  await packageDesktop();
}
finally {
  lock.close();
}
