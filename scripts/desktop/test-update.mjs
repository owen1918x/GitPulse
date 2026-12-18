import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { spawn } from 'node:child_process';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { appendFile, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { installerName } from '../../apps/desktop/src/installer.ts';
import { buildApplication } from './build.mjs';

if (process.platform !== 'win32')
  throw new Error('仅适用于 Windows');
const require = createRequire(import.meta.url);
const asar = createRequire(require.resolve('@electron/packager'))('@electron/asar');
const root = await mkdtemp(join(tmpdir(), 'gitpulse-update-'));
const source = join(root, 'source');
const runtime = join(root, 'runtime');
const profile = join(root, 'profile');
const archive = join(runtime, 'resources', 'app.asar');
const keys = generateKeyPairSync('ed25519');
process.env.GITPULSE_UPDATE_PUBLIC_KEY = keys.publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const digest = bytes => createHash('sha256').update(bytes).digest('hex');

// Add the network fixture only to disposable archives. The restarted client
// records its own version after opening the real database and renderer.
const fixture = `
import { app as testApp, net as testNet } from 'electron';
import * as testFS from 'node:fs';
import { join as testJoin } from 'node:path';
const fixtureFile = name => testJoin(process.env.GITPULSE_HOME, name);
if (!process.argv.includes('--smoke-test')) {
  testNet.fetch = async url => new Response(testFS.readFileSync(fixtureFile(url.endsWith('.json') ? 'manifest' : 'patch')));
  testApp.once('browser-window-created', (_, win) => {
    win.webContents.on('console-message', (details) => {
      if (details.message === 'verified-progress') testFS.writeFileSync(fixtureFile('progress'), 'ok');
    });
    win.webContents.once('did-finish-load', async () => {
      try {
        const run = script => win.webContents.executeJavaScript(script);
        for(let i=0; i<100 && !await run('!!document.querySelector("main h1")'); i++)
          await new Promise(r => setTimeout(r, 100));
        if (!await run('!!document.querySelector("main h1")')) throw new Error('Window unavailable');
        if (process.argv.includes('--exercise-update')) {
          await run("window.gitpulseDesktop.update('check')");
          await run(\`(() => {
            const api = window.gitpulseDesktop;
            const task = crypto.randomUUID();
            const phases = new Set();
            api.onUpdateProgress(crypto.randomUUID(), () => phases.add('wrong'));
            api.onUpdateProgress(task, ({ phase }) => {
              phases.add(phase);
              if (phase === 'preparing' && phases.has('downloading') && phases.has('verifying') && !phases.has('wrong'))
                console.log('verified-progress');
            });
            return api.update('install', task);
          })()\`);
          return;
        }
        testFS.writeFileSync(fixtureFile('restarted'), testApp.getVersion());
      } catch(e) {
        testFS.writeFileSync(fixtureFile('failure'), String(e));
      }
      testApp.quit();
    });
  });
}
`;
async function pack(file, version, mode) {
  const path = join(source, 'package.json');
  const pkg = JSON.parse(await readFile(path, 'utf8'));
  await writeFile(path, JSON.stringify({ ...pkg, version }));
  if (mode === 'rolled-back') {
    await appendFile(join(source, 'main.mjs'), `
if (process.argv.includes('--update-probe') && !process.execPath.includes('preflight'))
  testApp.whenReady().then(() => testApp.exit(2));
`);
  }
  if (mode === 'failed') {
    await appendFile(join(source, 'main.mjs'), `
if (process.argv.includes('--update-probe') && process.execPath.includes('preflight'))
  testApp.whenReady().then(() => process.exit(3));
`);
  }
  await asar.createPackage(source, file);
  asar.uncacheAll();
}
async function exercise(version, mode) {
  const path = join(root, 'patch');
  await pack(path, version, mode);
  const previous = digest(await readFile(archive));
  const sha256 = digest(await readFile(path));
  const patch = { file: `GitPulse-Update-${version}-${process.arch}.asar`, sha256, electron: require('electron/package.json').version };
  const payload = JSON.stringify({ version, file: installerName(version, process.arch, process.platform), sha256, patch });
  const signature = sign(null, Buffer.from(payload), keys.privateKey).toString('base64');
  await writeFile(join(root, 'manifest'), JSON.stringify({ payload, signature }));
  await rm(join(root, 'progress'), { force: true });
  await rm(join(root, 'restarted'), { force: true });
  const child = spawn(join(runtime, 'UpdateFixture.exe'), [`--user-data-dir=${profile}`, '--exercise-update'], {
    cwd: root,
    env: { ...process.env, GITPULSE_HOME: '.' },
    timeout: 50000,
    windowsHide: true,
    stdio: 'ignore',
  });
  const exit = await new Promise((resolve, reject) => {
    child.once('exit', resolve);
    child.once('error', reject);
  });
  if (exit !== 0)
    throw new Error(`客户端异常退出 ${exit}`);
  for (let i = 0; i < 650; i++) {
    const failure = await readFile(join(root, 'failure'), 'utf8').catch(() => '');
    if (failure)
      throw new Error(failure);
    const restarted = await readFile(join(root, 'restarted'), 'utf8').catch(() => '');
    if (restarted) {
      assert.equal(await readFile(join(root, 'progress'), 'utf8'), 'ok');
      assert.equal(restarted, '1.0.1');
      assert.equal(await readFile(join(profile, 'last-update'), 'utf8'), mode);
      assert.equal(digest(await readFile(archive)), mode === 'installed' ? sha256 : previous);
      process.stdout.write(`Windows ${version}: ${mode} verified\n`);
      await delay(1200);
      return;
    }
    await delay(200);
  }
  throw new Error(`客户端重启超时，退出状态 ${exit}`);
}
try {
  await mkdir(profile);
  await writeFile(join(profile, 'desktop.json'), JSON.stringify({ shortcut: '', quitOnClose: true }));
  await cp(dirname(require('electron')), runtime, { recursive: true });
  await rm(join(runtime, 'resources', 'default_app.asar'), { force: true });
  await rename(join(runtime, 'electron.exe'), join(runtime, 'UpdateFixture.exe'));
  await buildApplication(source);
  await appendFile(join(source, 'main.mjs'), fixture);
  await pack(archive, '1.0.0');
  await exercise('1.0.1', 'installed');
  await exercise('1.0.2', 'rolled-back');
  await exercise('1.0.3', 'failed');
}
finally {
  await rm(root, { recursive: true, force: true, maxRetries: 8 });
}
