import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Store } from '@gitpulse/database';
import { expect, it } from 'vitest';

it('升级旧库保留报告历史，失败时回滚并释放数据库', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gp-schema-'));
  try {
    const initial = new Store(dir);
    for (const version of [1, 2]) {
      initial.put('report', String(version), {
        id: String(version),
        series: 'draft',
        version,
        time: version,
      });
    }
    initial.db.exec('DROP INDEX authors_active; PRAGMA user_version=1;');
    initial.db.close();
    const upgraded = new Store(dir);
    expect(upgraded.reports.map(r => r.version)).toEqual([2, 1]);
    expect(upgraded.list()).toHaveLength(1);
    const prior = new DatabaseSync(join(dir, upgraded.list()[0]), { readOnly: true });
    expect(prior.prepare('pragma user_version').get()?.user_version).toBe(1);
    prior.close();
    upgraded.db.exec('PRAGMA user_version=1; CREATE INDEX authors ON commits(author);');
    upgraded.db.close();
    expect(() => new Store(dir)).toThrow(/authors_active/);
    const db = new DatabaseSync(join(dir, 'data.sqlite'));
    db.exec('BEGIN IMMEDIATE');
    expect(db.prepare('select name from sqlite_master where name=\'authors\'').get()?.name).toBe(
      'authors',
    );
    expect(db.prepare('pragma user_version').get()?.user_version).toBe(1);
    db.close();
  }
  finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
