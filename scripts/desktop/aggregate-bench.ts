import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { statisticsSchema } from '../../apps/server/src/modules/statistics/statistics.schema';
import { queryStatistics } from '../../apps/server/src/modules/statistics/statistics.service';
import { Store } from '../../packages/database/index';
import { seed } from './large-fixture';

function measure(dir: string) {
  const filter = seed(dir);
  const store = new Store(dir);
  try {
    const sizeBefore = statSync(store.file).size;
    const detail = statisticsSchema.parse({ filter, limit: 50 });
    function query(options: Partial<typeof detail> = {}, raw = 500000) {
      const request = { ...detail, ...options };
      const start = performance.now();
      const result = queryStatistics(store, request);
      const ms = performance.now() - start;
      assert.equal(result.metrics.raw, raw);
      assert.equal(result.people.length, 100);
      assert.equal(Object.keys(result.projects).length, 50);
      assert.equal(result.rows.length, request.summary ? 0 : 50);
      if (!request.summary)
        assert.equal(result.total, raw);
      const digest = createHash('sha256').update(JSON.stringify(result)).digest('hex');
      return { ms, digest, count: result.metrics.count };
    }
    const first = query();
    const summary = query({ summary: true });
    const third = query({ offset: 100 });
    store.db.close();
    store.open();
    const sizeBuilt = statSync(store.file).size;
    const reopened = query();
    assert.equal(reopened.digest, first.digest);

    const repo = 'repo-0';
    const project = store.projects.find(p => p.id === repo);
    assert(project);
    const hashes = new Set(store.db.prepare('select hash from commits where repo=? and active=1').all(repo).map(r => String(r.hash)));
    assert.equal(hashes.size, 10000);
    const who = store.db.prepare('select author,email from commits where repo=? limit 1').get(repo)!;
    const hash = 'f'.repeat(40);
    hashes.add(hash);
    const start = performance.now();
    store.saveBatch(repo, [{
      hash,
      ts: Date.parse(`${filter.to}T23:59:59+08:00`) / 1000,
      author: String(who.author),
      email: String(who.email),
      subject: 'feat: additional module',
      merge: false,
      files: [{ path: 'src/new.ts', add: 17, del: 2, binary: false }],
      patch: hash,
    }]);
    store.activate(repo, hashes, { ...project, latest: hash });
    const writeMs = performance.now() - start;
    const updated = query({}, 500001);
    assert.equal(updated.count, first.count + 1);
    const updatedSummary = query({ summary: true }, 500001);
    assert.equal(updatedSummary.count, updated.count);
    store.db.exec('pragma wal_checkpoint(truncate)');
    const sizeAfter = statSync(store.file).size;
    return { date: filter.to, sizeBefore, sizeBuilt, sizeAfter, first, summary, third, reopened, writeMs, updated, updatedSummary };
  }
  finally {
    store.db.close();
  }
}

const [, , name, rounds = '3'] = process.argv;
assert(name && /^[a-z0-9-]+$/.test(name) && /^[1-9]$/.test(rounds), 'Usage: tsx scripts/desktop/aggregate-bench.ts agg-before 3');
mkdirSync('.local', { recursive: true });
const samples = [];
for (let i = 0; i < Number(rounds); i++) {
  const dir = mkdtempSync(join(tmpdir(), 'gitpulse-aggregate-'));
  process.env.GITPULSE_HOME = dir;
  try {
    const sample = measure(dir);
    samples.push(sample);
    writeFileSync(join('.local', `${name}.json`), JSON.stringify(samples, null, 2));
    console.log(sample);
  }
  finally {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
}
