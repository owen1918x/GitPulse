import assert from 'node:assert/strict';
import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { _electron as electron } from '@playwright/test';
import { execa } from 'execa';
import { installerName } from '../../apps/desktop/src/installer.ts';
import { archivePath, asar } from './archive.mjs';
import { executable, mac, outputDir, target } from './output.mjs';

const archive = archivePath(target);
const size = async file => (await stat(file)).size;
const elapsed = start => Math.round(performance.now() - start);

async function build() {
  const times = {};
  for (const step of ['build', 'build:desktop', 'build:installer']) {
    const start = performance.now();
    await execa('pnpm', [step], { stdio: 'inherit', env: { GITPULSE_PLATFORM_SIGN: 'false' } });
    times[step] = elapsed(start);
  }
  const { version } = JSON.parse(await readFile('package.json', 'utf8'));
  const files = await readdir(target, { recursive: true, withFileTypes: true });
  let unpacked = 0;
  for (const file of files) {
    if (file.isFile())
      unpacked += await size(join(file.parentPath, file.name));
  }
  asar.uncache(archive);
  return {
    ...times,
    unpacked,
    installer: await size(join(outputDir, installerName(version, process.arch, process.platform))),
    asar: await size(archive),
    worker: asar.statFile(archive, 'service-worker.mjs').size,
  };
}

async function launch() {
  const dir = await mkdtemp(join(tmpdir(), 'gitpulse-perf-'));
  const profile = join(dir, 'profile');
  let client;
  try {
    await mkdir(profile);
    await writeFile(join(profile, 'desktop.json'), JSON.stringify({ shortcut: '', quitOnClose: true }));
    const start = performance.now();
    client = await electron.launch({
      executablePath: executable,
      args: [`--user-data-dir=${profile}`],
      cwd: dir,
      env: { ...process.env, GITPULSE_HOME: dir },
      timeout: 30000,
    });
    const page = await client.firstWindow();
    page.setDefaultTimeout(15000);
    await page.waitForFunction(() => {
      const button = document.querySelector('button[aria-label="日期、人员和高级筛选"]');
      return button?.getClientRects().length && !button.matches(':disabled') && document.querySelector('.home .metrics');
    });
    const ready = elapsed(start);
    await delay(2000);
    const metrics = await client.evaluate(({ app }) => app.getAppMetrics().map(p => ({
      type: p.type,
      kb: p.memory.workingSetSize,
    })));
    const session = await page.context().newCDPSession(page);
    const paths = [];
    session.on('Debugger.scriptParsed', ({ url }) => {
      if (url.startsWith('gitpulse://'))
        paths.push(new URL(url).pathname);
    });
    await session.send('Debugger.enable');
    await session.detach();
    const scripts = [...new Set(paths.filter(p => /^\/assets\/[\w.-]+\.js$/.test(p)))];
    assert(scripts.length > 0);
    const js = scripts.reduce((sum, p) => sum + asar.statFile(archive, join('web', p)).size, 0);
    const command = performance.now();
    await page.keyboard.press(mac ? 'Meta+k' : 'Control+k');
    await page.getByRole('combobox', { name: '搜索页面与操作' }).waitFor();
    const commandMs = elapsed(command);
    await page.keyboard.press('Escape');
    await page.getByRole('combobox', { name: '搜索页面与操作' }).waitFor({ state: 'hidden' });
    const link = page.locator('a[href="/analytics"]').first();
    await link.waitFor();
    const analysis = performance.now();
    await link.evaluate(el => el.click());
    await page.waitForFunction(() => !!document.querySelector('.analytics-content .metrics'));
    return { ready, js, command: commandMs, analytics: elapsed(analysis), processes: metrics.length, workingSetKB: metrics.reduce((sum, p) => sum + p.kb, 0) };
  }
  finally {
    await client?.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

const [mode, count] = process.argv.slice(2);
assert(process.env.GITPULSE_RELEASE_DIR, '请指定专用 GITPULSE_RELEASE_DIR');
assert(['build', 'launch'].includes(mode) && /^[1-9]\d?$/.test(count));
await mkdir(outputDir, { recursive: true });
const samples = [];
for (let i = 0; i < Number(count); i++) {
  const sample = mode === 'build' ? await build() : await launch();
  samples.push(sample);
  console.log('Sample', sample);
  await writeFile(join(outputDir, `${mode}.json`), JSON.stringify(samples, null, 2));
}
