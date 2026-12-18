import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { createPublicKey, randomUUID } from 'node:crypto';
import { appendFile, cp, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { _electron as electron } from '@playwright/test';
import { execa } from 'execa';
import { buildApplication } from './build.mjs';

// Exercise the real latest/download channel, including signature checks and
// detached restart. Only the starting archive has a synthetic version.
assert.equal(process.platform, 'win32');
const key = process.env.GITPULSE_UPDATE_PUBLIC_KEY;
assert(key, '需要提供 GITPULSE_UPDATE_PUBLIC_KEY');
assert.equal(createPublicKey({ key: Buffer.from(key, 'base64'), format: 'der', type: 'spki' }).asymmetricKeyType, 'ed25519');
const require = createRequire(import.meta.url);
const asar = createRequire(require.resolve('@electron/packager'))('@electron/asar');
const root = await mkdtemp(join(tmpdir(), 'gitpulse-online-'));
const source = join(root, 'source');
const runtime = join(root, 'runtime');
const profile = join(root, 'profile');
const executablePath = join(runtime, 'GPOnline.exe');
const env = { ...process.env, GITPULSE_HOME: join(root, 'data') };
const note = randomUUID();

async function prepare() {
  await mkdir(profile);
  await writeFile(join(profile, 'desktop.json'), JSON.stringify({ shortcut: '', quitOnClose: true }));
  await cp(dirname(require('electron')), runtime, { recursive: true });
  await rm(join(runtime, 'resources', 'default_app.asar'), { force: true });
  await rename(join(runtime, 'electron.exe'), executablePath);
  const expected = await buildApplication(source);
  const pkg = join(source, 'package.json');
  await writeFile(pkg, JSON.stringify({ ...JSON.parse(await readFile(pkg, 'utf8')), version: '0.0.0' }));
  // Only the disposable starter drives the existing main-window bridge.
  await appendFile(join(source, 'main.mjs'), `
import { app as testApp } from 'electron';
import { writeFileSync as testWrite } from 'node:fs';
testApp.once('browser-window-created', (_, win) => {
  win.webContents.once('did-finish-load', async () => {
    try {
      const run = script => win.webContents.executeJavaScript(script);
      for (let i = 0; i < 100 && !await run('!!document.querySelector("main h1")'); i++)
        await new Promise(r => setTimeout(r, 150));
      // GitHub's latest redirect can briefly point at the previous release.
      const deadline = Date.now() + 90000;
      let target;
      for (;;) {
        try {
          target = await run("window.gitpulseDesktop.update('check')");
          if (target === ${JSON.stringify(expected)}) break;
        } catch (error) {
          if (Date.now() >= deadline) throw error;
        }
        if (Date.now() >= deadline) break;
        await new Promise(r => setTimeout(r, 5000));
      }
      if (target !== ${JSON.stringify(expected)}) throw new Error('Unexpected GitHub Release version');
      if (!(await run('window.gitpulseDesktop.health()')).autoInstall) throw new Error('Incompatible release');
      if (!await run(${JSON.stringify(`fetch('/api/notes/save', {
        method: 'POST', headers: { 'x-gitpulse': '1', 'content-type': 'application/json' },
        body: JSON.stringify({ id: '', date: '2026-01-01', time: '09:00', category: 'test', pid: '', text: '${note}' })
      }).then(r => r.ok)`)})) throw new Error('Fixture write failed');
      await run("window.gitpulseDesktop.update('install')");
    } catch (e) {
      testWrite(${JSON.stringify(join(root, 'failure'))}, String(e));
      testApp.quit();
    }
  });
});
`);
  await asar.createPackage(source, join(runtime, 'resources', 'app.asar'));
  asar.uncacheAll();
  return expected;
}

async function verify(expected) {
  const client = await electron.launch({ executablePath, args: [`--user-data-dir=${profile}`], env, timeout: 30000 });
  try {
    const page = await client.firstWindow({ timeout: 20000 });
    await page.locator('main h1').first().waitFor({ timeout: 20000 });
    assert.equal(await client.evaluate(({ app }) => app.getVersion()), expected);
    const notes = await page.evaluate(async () => {
      const state = await fetch('/api/state', {
        method: 'POST',
        headers: { 'x-gitpulse': '1', 'content-type': 'application/json' },
        body: '{}',
      });
      return (await state.json()).notes.map(item => item.text);
    });
    assert.deepEqual(notes, [note]);
    assert.equal(await page.evaluate(() => window.gitpulseDesktop.update('check')), null);
    const health = await page.evaluate(() => window.gitpulseDesktop.health());
    assert.equal(health.lastUpdate, 'installed');
  }
  finally {
    await client.close();
  }
}

// The restarted binary has no Playwright bridge. Check its visible window,
// then send a normal close to this temporary executable only.
async function closeRestarted() {
  const script = `
    $deadline = (Get-Date).AddSeconds(30)
    do {
      $app = Get-Process -Name GPOnline -ErrorAction SilentlyContinue |
        Where-Object { $_.Path -eq $env:GP_TEST_EXE -and $_.MainWindowHandle -ne 0 } |
        Select-Object -First 1
      if ($app) {
        if ($app.CloseMainWindow() -and $app.WaitForExit(15000)) { exit 0 }
        exit 1
      }
      Start-Sleep -Milliseconds 300
    } while ((Get-Date) -lt $deadline)
    exit 1`;
  await execa('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
    env: { GP_TEST_EXE: executablePath },
    windowsHide: true,
  });
}

try {
  const expected = await prepare();
  await execa(executablePath, [`--user-data-dir=${profile}`], { cwd: root, env, timeout: 380000, stdio: 'ignore' });
  const failure = await readFile(join(root, 'failure'), 'utf8').catch(() => '');
  if (failure)
    throw new Error(failure);
  const deadline = Date.now() + 145000;
  let result;
  while (!result && Date.now() < deadline) {
    result = await readFile(join(profile, 'last-update'), 'utf8').catch(() => '');
    await delay(300);
  }
  assert(result, '等待独立更新程序超时');
  await closeRestarted();
  assert.equal(result, 'installed');
  await verify(expected);
  process.stdout.write(`GitHub Release v${expected}: verified Windows update, restart and persisted data\n`);
}
finally {
  await rm(root, { recursive: true, force: true, maxRetries: 8 });
}
