import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { setTimeout as delay } from 'node:timers/promises';
import { _electron as electron } from '@playwright/test';
import { seed } from './large-fixture.ts';
import { cycles, queries as scenario } from './large-scenario.mjs';
import { executable, outputDir } from './output.mjs';

const elapsed = start => Math.round(performance.now() - start);
async function memory(client) {
  return client.evaluate(({ app }) => {
    const all = app.getAppMetrics();
    const sum = list => list.reduce((n, p) => n + p.memory.workingSetSize, 0);
    return { total: sum(all), utility: sum(all.filter(p => p.type === 'Utility')), renderer: sum(all.filter(p => p.type === 'Tab')) };
  });
}

async function navigate(page, route) {
  const start = performance.now();
  if (route)
    await page.locator(`a[href="${route}"]`).first().evaluate(el => el.click());
  await page.waitForFunction(analysis => analysis
    ? document.querySelectorAll('.dash canvas').length >= 4 && !!document.querySelector('.heat button.level4') && !!document.querySelector('.dash .commit')
    : document.querySelectorAll('.summary .week button').length === 7 && !!document.querySelector('.home .entry'), route === '/analytics');
  return elapsed(start);
}

async function query(page, filter, options) {
  const start = performance.now();
  const result = await page.evaluate(async (body) => {
    const response = await fetch('/api/stats', {
      method: 'POST',
      headers: { 'x-gitpulse': '1', 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!response.ok)
      throw new Error('统计接口异常');
    return response.json();
  }, { filter, limit: 50, ...options });
  const ms = elapsed(start);
  assert.equal(result.metrics.raw, 500000);
  assert.equal(result.people.length, 100);
  assert.equal(Object.keys(result.projects).length, 50);
  if (!options.summary) {
    assert.equal(result.total, 500000);
    assert.equal(result.rows.length, 50);
  }
  return { ms, digest: createHash('sha256').update(JSON.stringify(result)).digest('hex') };
}

async function endurance(client, page) {
  const session = await page.context().newCDPSession(page);
  const samples = [];
  const start = performance.now();
  for (let i = 0; i <= 100; i++) {
    if (i) {
      await navigate(page, '/analytics');
      await navigate(page, '/');
      await delay(700);
    }
    if (i % 10)
      continue;
    const { usedSize } = await session.send('Runtime.getHeapUsage');
    const { nodes, jsEventListeners } = await session.send('Memory.getDOMCounters');
    const sample = { round: i, ms: elapsed(start), ...await memory(client), heap: Math.round(usedSize / 1024), nodes, jsEventListeners };
    console.log(sample);
    samples.push(sample);
  }
  await session.detach();
  return samples;
}

const longRun = process.argv[2] === 'endurance';
async function exercise() {
  const dir = await mkdtemp(join(tmpdir(), 'gitpulse-large-'));
  const profile = join(dir, 'profile');
  let client;
  try {
    const filter = seed(dir);
    await mkdir(profile);
    await writeFile(join(profile, 'desktop.json'), JSON.stringify({ shortcut: '', quitOnClose: true }));
    const start = performance.now();
    client = await electron.launch({
      executablePath: executable,
      args: [`--user-data-dir=${profile}`],
      cwd: dir,
      env: { ...process.env, GITPULSE_HOME: dir },
      timeout: 60000,
    });
    const page = await client.firstWindow();
    page.setDefaultTimeout(45000);
    await navigate(page);
    const home = elapsed(start);
    await delay(1000);
    if (longRun)
      return { date: filter.to, samples: await endurance(client, page) };
    const initial = await memory(client);
    const switches = [];
    for (let i = 0; i < cycles; i++) {
      const analysis = await navigate(page, '/analytics');
      const back = await navigate(page, '/');
      await delay(700);
      switches.push({ analysis, back, ...await memory(client) });
    }
    const before = await memory(client);
    let peak = before;
    const samplerControl = new AbortController();
    const poll = async () => {
      while (!samplerControl.signal.aborted) {
        const sample = await memory(client);
        if (sample.total > peak.total)
          peak = sample;
        await delay(150);
      }
    };
    const sampler = poll();
    const queries = [];
    try {
      for (const { options } of scenario)
        queries.push(await query(page, filter, options));
    }
    finally {
      samplerControl.abort();
      await sampler;
    }
    await delay(2000);
    return { date: filter.to, home, initial, switches, queries, peak, after: await memory(client) };
  }
  finally {
    await client?.close();
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}

const count = longRun ? '1' : process.argv[2] || '3';
assert(process.env.GITPULSE_RELEASE_DIR && /^[1-9]$/.test(count));
const samples = [];
for (let i = 0; i < Number(count); i++) {
  const sample = await exercise();
  samples.push(sample);
  await writeFile(join(outputDir, longRun ? 'endurance.json' : 'large.json'), JSON.stringify(samples, null, 2));
  if (!longRun)
    console.log(sample);
}
