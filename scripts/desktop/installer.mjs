import { mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import process from 'node:process';
import { Arch, build, Platform } from 'electron-builder';
import { installerName } from '../../apps/desktop/src/installer.ts';
import { assertBuildIdentity } from './build-identity.mjs';
import { checkArchive } from './check-package.mjs';
import { createIcon } from './icon.mjs';
import { mac, outputDir, target } from './output.mjs';

const require = createRequire(import.meta.url);
if (import.meta.main)
  await packageInstaller(target, outputDir);

export async function packageInstaller(source, dest, fixture = '') {
  if (fixture && (mac || !/^GPTest[a-f0-9]{12}$/.test(fixture)))
    throw new Error('安装测试标识无效');
  const archive = join(source, mac ? 'Contents/Resources' : 'resources', 'app.asar');
  checkArchive(archive);
  const asar = createRequire(require.resolve('@electron/packager'))('@electron/asar');
  const pkg = JSON.parse(asar.extractFile(archive, 'package.json'));
  if (fixture)
    pkg.name = fixture.toLowerCase();
  else
    assertBuildIdentity(pkg, JSON.parse(await readFile('package.json', 'utf8')).version);
  const stage = await mkdtemp(join(dest, '.installer-'));
  try {
    await writeFile(join(stage, 'package.json'), JSON.stringify(pkg));
    const signing = !fixture && process.env.GITPULSE_PLATFORM_SIGN === 'true';
    const platform = mac ? Platform.MAC : Platform.WINDOWS;
    const files = await build({
      projectDir: stage,
      prepackaged: source,
      publish: 'never',
      targets: platform.createTarget(mac ? 'dmg' : 'nsis', Arch[process.arch]),
      config: {
        appId: fixture ? `local.gitpulse.${fixture}` : 'local.gitpulse.desktop',
        productName: fixture || 'GitPulse',
        executableName: fixture || (mac ? 'GitPulse' : 'git-statistics'),
        electronVersion: require('electron/package.json').version,
        artifactName: installerName(pkg.version, process.arch, process.platform),
        icon: await createIcon(stage, mac),
        win: { signExecutable: signing },
        nsis: {
          oneClick: false,
          perMachine: false,
          allowToChangeInstallationDirectory: true,
          runAfterFinish: false,
          ...(fixture ? { createDesktopShortcut: false, createStartMenuShortcut: false, allowElevation: false, packElevateHelper: false } : {}),
        },
        forceCodeSigning: signing,
        mac: signing ? { notarize: true } : { identity: null },
      },
    });
    for (const file of files) {
      if (!file.endsWith(mac ? '.dmg' : '.exe'))
        continue;
      const name = join(dest, basename(file));
      await rename(file, name);
      process.stdout.write(`${name}\n`);
      return name;
    }
    throw new Error('未生成安装包');
  }
  finally {
    await rm(stage, { recursive: true, force: true, maxRetries: 4 });
  }
}
