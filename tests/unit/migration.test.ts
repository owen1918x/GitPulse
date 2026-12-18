import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Store } from '@gitpulse/database';
import { expect, it } from 'vitest';

it('旧 v2 库首次安装预聚合前仅备份一次，重开和恢复时不重复迁移备份', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gp-schema-v2-'));
  const store = new Store(dir);
  const rollups = 'select name from sqlite_master where name=\'stat_rollups\'';
  try {
    expect(store.list()).toHaveLength(0);
    store.put('note', 'old', { text: '保留历史' });
    store.db.exec(`
      DROP TRIGGER invalidate_rollup_insert;
      DROP TRIGGER invalidate_rollup_delete;
      DROP TRIGGER invalidate_rollup_update;
      DROP TABLE stat_rollups;
    `);
    store.db.close();
    store.open();
    expect(store.list()).toHaveLength(1);
    const [original] = store.list();
    const prior = new DatabaseSync(join(dir, original), { readOnly: true });
    try {
      expect(prior.prepare('pragma user_version').get()?.user_version).toBe(2);
      expect(prior.prepare(rollups).get()).toBeUndefined();
    }
    finally {
      prior.close();
    }
    store.db.close();
    store.open();
    expect(store.list()).toEqual([original]);
    expect(store.db.prepare(rollups).get()?.name).toBe('stat_rollups');
    store.remove('note', 'old');
    store.restore(original, true);
    // Restoration itself takes one safety snapshot before replacing the file.
    expect(store.list()).toHaveLength(2);
    expect(store.db.prepare('pragma user_version').get()?.user_version).toBe(2);
    expect(store.db.prepare(rollups).get()?.name).toBe('stat_rollups');
    expect(store.get('note', 'old')).toEqual({ text: '保留历史' });
  }
  finally {
    if (store.db.isOpen)
      store.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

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
