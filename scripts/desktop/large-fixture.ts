import assert from 'node:assert/strict';
import { join } from 'node:path';
import { Store } from '../../packages/database/index';
import { day, projectSchema } from '../../packages/shared/index';

const zone = 'Asia/Shanghai';

// Recreate the local index directly. Never run a sync or use a real repository.
export function seed(dir: string) {
  const store = new Store(dir);
  const to = day(Date.now(), zone);
  const midnight = Date.parse(`${to}T00:00:00+08:00`);
  const from = day(midnight - 364 * 86400000, zone);
  try {
    store.put('config', 'main', { ...store.config, zone, onboard: true });
    const insert = store.db.prepare(`WITH RECURSIVE seq(n) AS (
      SELECT 0 UNION ALL SELECT n+1 FROM seq WHERE n<9999
    ), batch AS (SELECT n, n + ? AS k FROM seq)
    INSERT INTO commits(repo, hash, ts, author, email, subject, mer, files, patch, active)
    SELECT ?, printf('%040x', k+1), ? - (n%365)*86400 + (k*173)%86400,
      'dev'||(k%100), 'dev'||(k%100)||'@example.test',
      (CASE WHEN k%3=0 THEN 'fix: ' ELSE 'feat: ' END)||'模块更新 '||k, k%43=0,
      json_array(json_object('path','src/module-'||(n%500)||'.ts','add',k%83,'del',k%19,'binary',json('false')),
                 json_object('path', CASE WHEN k%11=0 THEN 'dist/bundle.js' ELSE 'ui/view-'||(n%100)||'.vue' END,'add',k%17,'del',k%13,'binary',json('false'))),
      printf('%040x', k - (n%101=1)), 1 FROM batch`);
    store.transaction(() => {
      for (let i = 0; i < 50; i++) {
        const id = `repo-${i}`;
        store.put('project', id, projectSchema.parse({
          id,
          name: id,
          path: join(dir, id),
          branch: 'main',
          latest: '',
          remote: '',
          common: '',
          refs: ['main'],
          signature: 'indexed',
          sync: false,
          last: midnight,
        }));
        assert.equal(insert.run(i * 10000, id, midnight / 1000).changes, 10000);
      }
    });
    return { from, to, ids: [], people: [], group: '', tag: '', team: '' };
  }
  finally {
    store.db.close();
  }
}
