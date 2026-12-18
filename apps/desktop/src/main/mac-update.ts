import { execFileSync, spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rename, rmdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';

function run(file: string, ...args: string[]) {
  return execFileSync(file, args, { encoding: 'utf8', timeout: 90000, stdio: ['ignore', 'pipe', 'pipe'] }).trim();
}

function field(app: string, name: string) {
  return run('/usr/bin/plutil', '-extract', name, 'raw', '-o', '-', join(app, 'Contents/Info.plist'));
}
export function verifyBundle(installed: string, app: string, version: string) {
  const id = 'local.gitpulse.desktop';
  const executable = 'GitPulse';
  const binary = join(app, 'Contents/MacOS', executable);
  const arch = process.arch === 'arm64' ? 'arm64' : 'x86_64';
  if (field(installed, 'CFBundleIdentifier') !== id || field(app, 'CFBundleIdentifier') !== id
    || field(app, 'CFBundleExecutable') !== executable || field(app, 'CFBundleShortVersionString') !== version
    || !run('/usr/bin/file', '-b', binary).includes(arch)) {
    throw new Error('Unexpected update bundle');
  }
  // A Developer ID installation must stay on the same trusted signing identity.
  // A locally signed build authenticates the entire DMG via the pinned release key.
  const signer = spawnSync('/usr/bin/codesign', ['-dv', '--verbose=4', installed], { encoding: 'utf8' });
  if (signer.status !== 0)
    throw new Error('Cannot determine signing identity');
  if (!signer.stderr.includes('Signature=adhoc')) {
    const team = signer.stderr.match(/^TeamIdentifier=([A-Z0-9]+)$/m)?.[1];
    if (!team)
      throw new Error('Cannot determine developer team');
    run('/usr/bin/codesign', '--verify', '--strict', '-R', `anchor apple generic and certificate leaf[subject.OU] = "${team}" and certificate leaf[field.1.2.840.113635.100.6.1.13] exists`, app);
    run('/usr/sbin/spctl', '--assess', '--type', 'execute', app);
  }
  run('/usr/bin/codesign', '--verify', '--deep', '--strict', app);
}

export async function prepareMacBundle(installed: string, next: string, candidate: string, version: string) {
  const image = `${next}.dmg`;
  await rename(next, image);
  const mount = await mkdtemp(join(tmpdir(), 'gitpulse-mount-'));
  try {
    run('/usr/bin/hdiutil', 'attach', '-readonly', '-nobrowse', '-noautoopen', '-mountpoint', mount, image);
    try {
      await mkdir(dirname(candidate));
      run('/usr/bin/ditto', join(mount, 'GitPulse.app'), candidate);
    }
    finally {
      run('/usr/bin/hdiutil', 'detach', mount);
    }
  }
  finally {
    // Never recursively remove a mount point even on a failed detach.
    await rmdir(mount).catch(() => {});
  }
  verifyBundle(installed, candidate, version);
}

export function exchangeMacBundle(installed: string, candidate: string, rollback: boolean) {
  // Use the original installation's helper on both sides of the exchange.
  const original = rollback ? candidate : installed;
  run(join(original, 'Contents/MacOS/gitpulse-swap'), installed, candidate);
}
