import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../packages/database/index';
import { stats } from '../packages/git-engine/stats';
import { day, projectSchema } from '../packages/shared/index';

const dir = mkdtempSync(join(tmpdir(), 'gp-benchmark-'));
const s = new Store(dir);
try {
  const zone = 'Asia/Shanghai';
  s.put('config', 'main', { ...s.config, zone });
  const now = Date.now();
  const started = performance.now();
  const insert = s.db
    .prepare(`WITH RECURSIVE data(n) AS (SELECT 0 UNION ALL SELECT n+1 FROM data WHERE n<9999)
 INSERT INTO commits(repo,hash,ts,author,email,subject,mer,files,patch,active)
 SELECT ?,printf('%040x',n+?),?-(n%365)*86400,
 'dev'||(n%100),'dev'||(n%100)||'@example.test','feat: change '||n,0,
 '[{"path":"src/'||(n%500)||'.ts","add":10,"del":5,"binary":false},{"path":"ui/'||(n%100)||'.vue","add":4,"del":8,"binary":false}]',printf('%040x',n+?),1 FROM data`);
  for (let i = 0; i < 50; i++) {
    const id = `bench${i}`;
    s.put(
      'project',
      id,
      projectSchema.parse({
        id,
        name: id,
        branch: 'main',
        remote: '',
        common: '',
        path: id,
        latest: '',
        refs: ['main'],
        signature: 'sample',
        sync: false,
        last: now,
      }),
    );
    insert.run(id, i * 10000, Math.floor(now / 1000), i * 10000);
  }
  console.log(cpus()[0].model, process.version, 'fixture ms', Math.round(performance.now() - started));
  let dashboard = 0;
  for (const [days, offset, summary] of [
    [1, 0, false],
    [1, 1, true],
    [7, 0, true],
    [365, 0, true],
  ] as const) {
    const times: number[] = [];
    let count = 0;
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      const result = stats(
        s,
        {
          from: day(now - (days - 1 + offset) * 86400000, zone),
          to: day(now - offset * 86400000, zone),
          ids: [],
          people: [],
          group: '',
          tag: '',
          team: '',
        },
        summary,
      );
      times.push(Math.round(performance.now() - start));
      count = result.metrics.count;
      assert.equal(result.people.length, 100);
      if (days === 365)
        assert.equal(count, 500000);
    }
    console.log({ days, offset, summary, count, times_ms: times });
    if (days < 365)
      dashboard += times[0];
  }
  console.log('dashboard cold queries ms', dashboard);
}
finally {
  s.db.close();
  rmSync(dir, { recursive: true, force: true });
}
