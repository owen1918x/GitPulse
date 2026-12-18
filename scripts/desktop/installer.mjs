import { mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import process from 'node:process';
import { Arch, build, Platform } from 'electron-builder';
import { installerName } from '../../apps/desktop/src/installer.ts';
import { checkArchive } from './check-package.mjs';
import { createIcon } from './icon.mjs';
import { mac, outputDir, target } from './output.mjs';

const require = createRequire(import.meta.url);
const archive = join(target, mac ? 'Contents/Resources' : 'resources', 'app.asar');
checkArchive(archive);
const asar = createRequire(require.resolve('@electron/packager'))('@electron/asar');
const pkg = asar.extractFile(archive, 'package.json');
const stage = await mkdtemp(join(outputDir, '.installer-'));
try {
  await writeFile(join(stage, 'package.json'), pkg);
  const signing = process.env.GITPULSE_PLATFORM_SIGN === 'true';
  const platform = mac ? Platform.MAC : Platform.WINDOWS;
  const files = await build({
    projectDir: stage,
    prepackaged: target,
    publish: 'never',
    targets: platform.createTarget(mac ? 'dmg' : 'nsis', Arch[process.arch]),
    config: {
      appId: 'local.gitpulse.desktop',
      productName: 'GitPulse',
      executableName: mac ? 'GitPulse' : 'git-statistics',
      electronVersion: require('electron/package.json').version,
      artifactName: installerName(JSON.parse(pkg).version, process.arch, process.platform),
      icon: await createIcon(stage, mac),
      win: { signExecutable: signing },
      nsis: {
        oneClick: false,
        perMachine: false,
        allowToChangeInstallationDirectory: true,
        runAfterFinish: false,
      },
      forceCodeSigning: signing,
      mac: signing ? { notarize: true } : { identity: null },
    },
  });
  for (const file of files) {
    if (!file.endsWith(mac ? '.dmg' : '.exe'))
      continue;
    const name = join(outputDir, basename(file));
    await rename(file, name);
    process.stdout.write(`${name}\n`);
  }
}
finally {
  await rm(stage, { recursive: true, force: true, maxRetries: 4 });
}
