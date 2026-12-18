import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm, rmdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { _electron as electron } from '@playwright/test';
import { Arch, build, Platform } from 'electron-builder';
import { execa } from 'execa';
import { buildApplication } from './build.mjs';
import { checkArchive } from './check-package.mjs';
import { createIcon } from './icon.mjs';
import { packageInstaller } from './installer.mjs';

if (process.platform !== 'win32')
  throw new Error('安装验证仅适用于 Windows');
// Temporary NSIS fixtures are discarded after installation. Leave release compression unchanged.
process.env.ELECTRON_BUILDER_COMPRESSION_LEVEL ??= '1';
const require = createRequire(import.meta.url);
const name = `GPTest${randomBytes(6).toString('hex')}`;
const cache = join(process.env.LOCALAPPDATA, `${name.toLowerCase()}-updater`);
assert(!existsSync(cache));
const root = await mkdtemp(join(tmpdir(), 'gitpulse-install-'));
const source = join(root, 'source');
const install = join(root, 'Installed app');
const executablePath = join(install, `${name}.exe`);
const profile = join(root, 'profile');
const home = join(root, 'data');
const env = { ...process.env, GITPULSE_HOME: home };
// NSIS reads /D= and _?= as the entire trailing string, including unquoted spaces.
function run(file, args) {
  return execa(file, args, {
    env,
    cwd: root,
    windowsHide: true,
    windowsVerbatimArguments: true,
    timeout: 120000,
  });
}

async function setup(version) {
  const pkg = join(source, 'package.json');
  const metadata = JSON.parse(await readFile(pkg, 'utf8'));
  await writeFile(pkg, JSON.stringify({ ...metadata, productName: name, version }));
  const output = join(root, version);
  await mkdir(output);
  let dir;
  await build({
    projectDir: source,
    publish: 'never',
    targets: Platform.WINDOWS.createTarget('dir', Arch[process.arch]),
    config: {
      appId: `local.gitpulse.${name}`,
      directories: { output },
      executableName: name,
      electronVersion: require('electron/package.json').version,
      electronDist: dirname(require('electron')),
      npmRebuild: false,
      win: { signExecutable: false },
      icon: await createIcon(output, false),
      afterPack(context) { dir = context.appOutDir; },
    },
  });
  assert(dir);
  return packageInstaller(dir, output, name);
}
async function verify(version, create) {
  checkArchive(join(install, 'resources', 'app.asar'));
  const client = await electron.launch({
    executablePath,
    args: [`--user-data-dir=${profile}`],
    env,
    timeout: 30000,
  });
  try {
    assert.equal(await client.evaluate(({ app }) => app.getVersion()), version);
    const window = await client.firstWindow();
    await window.locator('h1').first().waitFor({ timeout: 15000 });
    const notes = await window.evaluate(async ({ create, name }) => {
      async function post(path, body = {}) {
        const response = await fetch(`/api/${path}`, { method: 'POST', headers: { 'x-gitpulse': '1', 'content-type': 'application/json' }, body: JSON.stringify(body) });
        if (!response.ok)
          throw new Error(`${path} failed`);
        return response.json();
      }
      if (create)
        await post('notes/save', { id: '', date: '2026-01-01', time: '09:00', category: 'test', pid: '', text: name });
      return (await post('state')).notes.map(note => note.text);
    }, { create, name });
    assert.deepEqual(notes, [name]);
    console.log('Verified', version);
  }
  finally {
    await client.close();
  }
}

async function uninstall() {
  const file = join(install, `Uninstall ${name}.exe`);
  if (existsSync(file)) {
    await run(file, ['/S', '/currentuser', `_?=${install}`]);
    for (let i = 0; i < 100 && existsSync(executablePath); i++) await delay(100);
  }
  assert(!existsSync(executablePath));
}

async function exercise(first, second) {
  await mkdir(profile);
  await writeFile(join(profile, 'desktop.json'), JSON.stringify({ quitOnClose: true, shortcut: '' }));
  try {
    await run(first, ['/S', '/currentuser', `/D=${install}`]);
    await verify('1.0.0', true);
    await run(second, ['/S', '/currentuser']);
    await verify('1.0.1', false);
    const db = join(home, 'data.sqlite');
    const before = await readFile(db);
    await uninstall();
    assert((await readFile(db)).equals(before));
    console.log('Uninstall preserved database');
  }
  finally {
    if (existsSync(executablePath))
      await uninstall();
  }
}

try {
  await buildApplication(source);
  await exercise(await setup('1.0.0'), await setup('1.0.1'));
}
finally {
  if (!existsSync(executablePath)) {
    await rm(root, { recursive: true, force: true, maxRetries: 5 });
    // NSIS leaves its own installer in LocalAppData even after a successful uninstall.
    if (existsSync(cache)) {
      await rm(join(cache, 'installer.exe'), { force: true });
      await rmdir(cache);
    }
  }
}
