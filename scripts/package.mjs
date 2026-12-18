import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { Arch, build, Platform } from 'electron-builder';
import { buildApplication } from './desktop/build.mjs';
import { checkArchive } from './desktop/check-package.mjs';
import { createIcon } from './desktop/icon.mjs';
import { mac, outputDir, target } from './desktop/output.mjs';

async function distribute(stage, dir) {
  await buildApplication(dir);
  const require = createRequire(import.meta.url);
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
  // Publish only a complete build. Keep the previous version available for rollback.
  const old = `${target}.previous-${Date.now()}`;
  const exists = existsSync(target);
  if (exists)
    await rename(target, old);
  try {
    await rename(root, target);
  }
  catch (error) {
    if (exists)
      await rename(old, target);
    throw error;
  }
  process.stdout.write(`GitPulse ${target}\n`);
}
if (!existsSync('dist/web/index.html'))
  throw new Error('请先运行 pnpm build');
await mkdir(outputDir, { recursive: true });
const stage = await mkdtemp(join(outputDir, '.desktop-'));
try {
  // Keep the generated manifest outside this workspace so builder cannot inherit root dependencies.
  const temp = await mkdtemp(join(tmpdir(), 'gitpulse-build-'));
  try {
    await distribute(stage, join(temp, 'application'));
  }
  finally {
    await rm(temp, { recursive: true, force: true, maxRetries: 4 });
  }
}
finally {
  await rm(stage, { recursive: true, force: true, maxRetries: 4 });
}
