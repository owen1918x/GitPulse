import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { appendFile, cp, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from '@playwright/test';

async function freePort() {
  const server = createServer();
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const port = String(server.address().port);
  server.close();
  await once(server, 'close');
  return port;
}

// Only manipulate sources in a temporary workspace. Keep the API and shared package
// linked to the copies: linking all node_modules directly would test live sources.
const root = await mkdtemp(join(tmpdir(), 'gitpulse-dev-check-'));
const file = name => join(root, name);
async function link(name, target) {
  await mkdir(dirname(file(name)), { recursive: true });
  await symlink(target, file(name), 'junction');
}
async function prepare() {
  for (const name of ['apps', 'packages', 'scripts', 'tooling/tsconfig', 'package.json', 'pnpm-workspace.yaml', 'tsconfig.json', 'electron.vite.config.mjs']) {
    await cp(name, file(name), {
      recursive: true,
      filter: path => !['node_modules', 'prototype', 'dist'].includes(basename(path)) && !basename(path).startsWith('.env'),
    });
  }
  await link('node_modules', resolve('node_modules'));
  await link('apps/web/node_modules', resolve('apps/web/node_modules'));
  await link('apps/desktop/node_modules/@gitpulse/server', file('apps/server'));
  await link('apps/server/node_modules/@gitpulse/shared', file('packages/shared'));
  const profile = file('.local/dev-desktop/profile');
  await mkdir(profile, { recursive: true });
  await writeFile(join(profile, 'desktop.json'), JSON.stringify({ quitOnClose: true, shortcut: '' }));
}
async function change(name, before, after) {
  const source = await readFile(file(name), 'utf8');
  assert(source.includes(before), name);
  await writeFile(file(name), source.replace(before, after));
}
async function verify() {
  const port = await freePort();
  const debug = await freePort();
  const formal = file('production');
  const worker = 'apps/desktop/src/main/service-worker.ts';
  await appendFile(file(worker), '\nexport const = invalidFixture;\n');
  const dev = spawn(process.execPath, ['scripts/desktop/run.mjs', 'dev', `--remote-debugging-port=${debug}`], {
    cwd: root,
    windowsHide: true,
    env: { ...process.env, GITPULSE_HOME: formal, GITPULSE_DEV_PORT: port },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  const exit = once(dev, 'exit');
  let output = '';
  for (const stream of [dev.stdout, dev.stderr]) stream.on('data', data => output += data);
  async function waitFor(text) {
    for (let attempt = 0; attempt < 450 && dev.exitCode === null; attempt++) {
      if (output.includes(text)) {
        output = output.slice(output.indexOf(text) + text.length);
        return;
      }
      await delay(200);
    }
    throw new Error(`等待失败 ${text}\n${output.slice(-1500)}`);
  }
  let browser;
  async function connect() {
    await waitFor('DevTools listening');
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${debug}`);
    const context = browser.contexts()[0];
    const page = context.pages()[0] ?? await context.waitForEvent('page');
    page.on('pageerror', error => console.error(error.message));
    page.on('response', (response) => {
      if (response.status() >= 400)
        console.error('资源加载失败', response.status(), new URL(response.url()).pathname);
    });
    await page.waitForSelector('.shell', { timeout: 30000 });
    return page;
  }
  try {
    await waitFor('invalidFixture');
    await waitFor('开发构建失败');
    await change(worker, 'export const = invalidFixture;', '');
    let page = await connect();
    assert(!existsSync(formal));
    assert(existsSync(file('.local/dev-desktop/data.sqlite')));
    assert.equal((await fetch(`http://127.0.0.1:${port}/`)).status, 403);
    console.log('首编译失败后恢复，数据库与开发端口隔离通过');
    await page.evaluate(() => window.testMarker = 42);
    await change('apps/web/src/layouts/AppShell.vue', '<template>', '<template><span hidden id="hot-test"></span>');
    await page.waitForSelector('#hot-test', { state: 'attached' });
    await appendFile(file('apps/web/src/styles/index.css'), '\nbody { --hot-test: yes }');
    await page.waitForFunction(() => getComputedStyle(document.body).getPropertyValue('--hot-test').trim() === 'yes');
    await change('apps/web/src/layouts/navigation.ts', '工作空间', '测试工作空间');
    await page.getByText('测试工作空间', { exact: true }).first().waitFor();
    assert.equal(await page.evaluate(() => window.testMarker), 42);
    console.log('Vue、CSS、前端 TypeScript 保留页面状态');
    const route = 'apps/server/src/modules/settings/settings.route.ts';
    const state = () => page.evaluate(async () => (await (await fetch('/api/state', {
      method: 'POST',
      headers: { 'x-gitpulse': '1', 'content-type': 'application/json' },
      body: '{}',
    })).json()).testMarker);
    await change(route, 'agents: detected,', 'agents: detected, testMarker: \'server\',');
    await waitFor('后台服务已重启');
    assert.equal(await state(), 'server');
    await appendFile(file('packages/shared/index.ts'), '\nexport const testValue = \'shared\';\n');
    await change(route, 'testMarker: \'server\'', 'testMarker: (await import(\'@gitpulse/shared\')).testValue');
    await waitFor('后台服务已重启');
    assert.equal(await state(), 'shared');
    await change('packages/shared/index.ts', 'testValue = \'shared\'', 'testValue = \'updated\'');
    await waitFor('后台服务已重启');
    assert.equal(await state(), 'updated');
    assert.equal(await page.evaluate(() => window.testMarker), 42);
    console.log('API 和领域包新代码已生效，窗口未重载');
    await appendFile(file('apps/desktop/src/preload.ts'), '\ncontextBridge.exposeInMainWorld(\'testReload\', true);\n');
    await page.waitForFunction(() => window.testReload === true, null, { timeout: 45000 });
    await page.waitForSelector('.shell');
    await appendFile(file('apps/desktop/src/main/index.ts'), '\n// restart\n');
    page = await connect();
    assert.equal(await state(), 'updated');
    console.log('预加载重载和主进程重启通过');
    // Simulate the launching terminal closing. Closing just the CDP target bypasses
    // Electron's window close event and leaves the tray application running.
    dev.disconnect();
    assert.equal(await Promise.race([exit.then(([code]) => code), delay(12000, -1, { ref: false })]), 0);
  }
  finally {
    if (dev.connected)
      dev.disconnect();
    await browser?.close();
    if (dev.exitCode === null)
      await Promise.race([exit, delay(8000, undefined, { ref: false }).then(() => dev.kill())]);
    await exit;
  }
}
try {
  await prepare();
  await verify();
}
finally {
  await rm(root, { recursive: true, force: true, maxRetries: 5 });
}
