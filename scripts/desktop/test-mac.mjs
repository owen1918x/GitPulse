import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawnSync } from 'node:child_process';
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { appendFile, copyFile, mkdir, mkdtemp, readFile, realpath, rm, rmdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { execa } from 'execa';
import { installerName } from '../../apps/desktop/src/installer.ts';
import { checkDownload, verifyManifest } from '../../apps/desktop/src/main/update-policy.ts';
import { buildApplication } from './build.mjs';
import { outputDir } from './output.mjs';

assert.equal(process.platform, 'darwin');
const online = process.argv.includes('--online');
const require = createRequire(import.meta.url);
const asar = createRequire(require.resolve('@electron/packager'))('@electron/asar');
const { version } = JSON.parse(await readFile('package.json', 'utf8'));
const file = installerName(version, process.arch, process.platform);
const keys = online ? null : generateKeyPairSync('ed25519');
if (keys)
  process.env.GITPULSE_UPDATE_PUBLIC_KEY = keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const key = process.env.GITPULSE_UPDATE_PUBLIC_KEY;
assert(key, 'Missing Ed25519 public key');
const root = await realpath(await mkdtemp(join(tmpdir(), 'gitpulse-mac-')));
const installed = join(root, 'Applications', 'GitPulse.app');
const source = join(root, 'source');
const dmg = join(root, file);
const executable = app => join(app, 'Contents/MacOS/GitPulse');
const archive = app => join(app, 'Contents/Resources/app.asar');
const digest = data => createHash('sha256').update(data).digest('hex');
const verifySignature = app => execa('codesign', ['--verify', '--deep', '--strict', app]);

async function download() {
  const releases = 'https://github.com/owen1918x/GitPulse/releases';
  const manifest = await fetch(`${releases}/download/v${version}/gitpulse-darwin-${process.arch}.json`, { signal: AbortSignal.timeout(30000) });
  assert(manifest.ok, `Manifest HTTP ${manifest.status}`);
  const release = verifyManifest(await manifest.text(), key, 'darwin', process.arch, '0.0.0');
  assert.equal(release?.file, file);
  await execa('curl', ['--proto', '=https', '-fLsS', '--retry', '3', '--max-time', '180', '-o', dmg, `${releases}/download/v${version}/${file}`]);
  checkDownload(await readFile(dmg), release);
}

async function install() {
  if (online)
    await download();
  else
    await copyFile(join(outputDir, file), dmg);
  const mount = await mkdtemp(join(tmpdir(), 'gitpulse-mount-'));
  await mkdir(join(root, 'Applications'));
  await execa('hdiutil', ['attach', '-readonly', '-nobrowse', '-mountpoint', mount, dmg]);
  try {
    await execa('ditto', [join(mount, 'GitPulse.app'), installed]);
  }
  finally {
    await execa('hdiutil', ['detach', mount]);
    await rmdir(mount).catch(() => {});
  }
  await verifySignature(installed);
  const probe = await mkdtemp(join(tmpdir(), 'gitpulse-desktop-mac-'));
  try {
    await execa(executable(installed), ['--smoke-test', '--update-probe'], { env: { GITPULSE_HOME: probe }, cwd: probe, timeout: 75000 });
    const report = JSON.parse(await readFile(join(probe, 'desktop-test.json'), 'utf8'));
    assert(report.ok && report.version === version);
    console.log('Installed and launched GitPulse from DMG', version, process.arch);
  }
  finally {
    await rm(probe, { recursive: true, force: true });
  }
}

// Never change the signed release or its disk image. Only repack and ad hoc
// sign copies used as the bootstrap client and the fault-injection candidate.
async function fixture(dir, old) {
  await mkdir(dir);
  const app = join(dir, 'GitPulse.app');
  const pkg = join(source, 'package.json');
  const main = join(source, 'main.mjs');
  const contents = await readFile(main, 'utf8');
  const metadata = JSON.parse(await readFile(pkg, 'utf8'));
  const appVersion = old ? '0.0.0' : version;
  const hook = old
    ? await readFile('scripts/desktop/mac-update-fixture.mjs', 'utf8')
    : `import faultProcess from 'node:process';
       if (faultProcess.argv.includes('--update-probe') && !faultProcess.execPath.includes('/preflight/')) {
         faultProcess.on('SIGTERM', () => {});
         Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0);
       }`;
  await execa('ditto', [installed, app]);
  try {
    await writeFile(pkg, JSON.stringify({ ...metadata, version: appVersion }));
    await appendFile(main, `\n${hook}\n`);
    await rm(archive(app));
    await asar.createPackage(source, archive(app));
    asar.uncacheAll();
  }
  finally {
    await writeFile(pkg, JSON.stringify(metadata));
    await writeFile(main, contents);
  }
  const plist = join(app, 'Contents/Info.plist');
  for (const field of ['CFBundleShortVersionString', 'CFBundleVersion'])
    await execa('plutil', ['-replace', field, '-string', appVersion, plist]);
  const hash = digest(asar.getRawHeader(archive(app)).headerString);
  const integrity = { 'Resources/app.asar': { algorithm: 'SHA256', hash } };
  await execa('plutil', ['-replace', 'ElectronAsarIntegrity', '-json', JSON.stringify(integrity), plist]);
  await execa('codesign', ['--force', '--deep', '--sign', '-', app]);
  await verifySignature(app);
  return app;
}

async function offlineResponse(home, rollback) {
  const image = join(home, 'image.dmg');
  if (rollback) {
    const bad = join(root, 'candidate');
    await fixture(bad, false);
    await execa('hdiutil', ['create', '-srcfolder', bad, '-format', 'UDZO', '-volname', 'GitPulse test', image]);
  }
  else {
    await copyFile(dmg, image);
  }
  const payload = JSON.stringify({ file, version, sha256: digest(await readFile(image)) });
  const signature = sign(null, Buffer.from(payload), keys.privateKey).toString('base64');
  await writeFile(join(home, 'manifest'), JSON.stringify({ payload, signature }));
}

function restartedPid(binary, profile) {
  const result = spawnSync('/bin/ps', ['-axww', '-o', 'pid=,command='], { encoding: 'utf8', maxBuffer: 16777216 });
  assert.equal(result.status, 0, 'Failed to enumerate temporary client');
  for (const line of result.stdout.split('\n')) {
    const match = line.trim().match(/^(\d+)\s+(\S.*)$/);
    if (match?.[2].startsWith(`${binary} --user-data-dir=${profile}`))
      return Number(match[1]);
  }
}

async function stopRelaunched(binary, profile, db) {
  const deadline = Date.now() + 245000;
  let ready = false;
  while (Date.now() < deadline) {
    if (restartedPid(binary, profile)) {
      const check = await execa('/usr/sbin/lsof', ['-t', db], { timeout: 8000, reject: false });
      if (check.exitCode === 0 && check.stdout) {
        ready = true;
        break;
      }
    }
    await delay(500);
  }
  const pid = restartedPid(binary, profile);
  assert(pid, 'Relaunched client not found');
  process.kill(pid, 'SIGTERM');
  for (let i = 0; i < 40 && restartedPid(binary, profile); i++) {
    await delay(500);
    // Only terminate the exact temporary instance if it ignored graceful shutdown.
    if (i === 19 && restartedPid(binary, profile) === pid)
      process.kill(pid, 'SIGKILL');
  }
  assert(!restartedPid(binary, profile), 'Temporary client still running');
  assert(ready, 'Relaunched client did not open the isolated database');
}

let cleanup = true;
async function exercise(rollback) {
  const dir = await mkdtemp(join(root, 'case-'));
  const app = await fixture(join(dir, 'Applications'), true);
  const home = join(dir, 'data');
  const profile = join(dir, 'profile');
  const note = randomUUID();
  await mkdir(home);
  await mkdir(profile);
  await writeFile(join(profile, 'desktop.json'), JSON.stringify({ shortcut: '', quitOnClose: true }));
  await writeFile(join(home, 'fixture.json'), JSON.stringify({ online, version, note }));
  if (!online)
    await offlineResponse(home, rollback);
  const expectedHash = digest(await readFile(archive(rollback ? app : installed)));
  cleanup = false;
  const started = Date.now();
  await execa(executable(app), [`--user-data-dir=${profile}`, '--exercise-update'], { cwd: dir, env: { GITPULSE_HOME: home }, timeout: 420000 });
  const failure = await readFile(join(home, 'failure'), 'utf8').catch(() => '');
  assert(!failure, failure);
  const db = join(home, 'data.sqlite');
  await stopRelaunched(executable(app), profile, db);
  cleanup = true;
  // During the atomic swap last-update holds a crash marker until the final probe completes.
  const status = await readFile(join(profile, 'last-update'), 'utf8');
  assert.equal(status, rollback ? 'rolled-back' : 'installed');
  if (rollback)
    assert(Date.now() - started >= 45000, 'Expected the post-install probe to time out');
  await verifySignature(app);
  assert.equal(digest(await readFile(archive(app))), expectedHash);
  const store = new DatabaseSync(db, { readOnly: true });
  try {
    assert.equal(store.prepare('SELECT json_extract(value,\'$.text\') AS text FROM entries WHERE kind=\'note\'').get()?.text, note);
  }
  finally {
    store.close();
  }
  console.log(online ? 'GitHub Releases' : 'Local DMG', status, 'restart and data verified');
}
try {
  await install();
  await buildApplication(source);
  await exercise(false);
  if (!online)
    await exercise(true);
}
finally {
  if (cleanup)
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
}
