import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '@gitpulse/database';
import { configSchema, defaultPeople, mergeMembership, personId, projectSchema, restoreIdentity, updateMembership } from '@gitpulse/shared';
import { expect, it } from 'vitest';
import { saveProjects, updateLifecycle } from '../../apps/server/src/modules/projects/projects.service';

it('拆出主邮箱后不会与仍有其他邮箱的原人员重叠', () => {
  const config = configSchema.parse({ defaultScope: 'following', following: ['beta'], collections: [{ id: 'mobile', name: '客户端', members: ['alpha', 'beta'] }] });
  const identities = ['alpha', 'beta'].map(email => ({ email, name: 'Lee', author: 'Lee', team: '', bot: false }));
  expect(defaultPeople(config)).toEqual(['scope:following']);
  expect(personId(config, 'alpha')).not.toBe(personId(config, 'beta'));
  mergeMembership(config, identities, 'alpha');
  for (const p of identities)config.aliases[p.email] = { name: 'Lee', team: 'Test', bot: false, id: 'alpha' };
  expect(config.following).toEqual(['alpha']);
  expect(config.collections[0].members).toEqual(['alpha']);
  restoreIdentity(config, identities[0], 'new');
  expect(personId(config, 'alpha')).toBe('new');
  expect(personId(config, 'beta')).toBe('alpha');
  expect(config.following).toEqual(['alpha']);
  updateMembership(config, ['alpha'], '忽略');
  expect(config.following).toEqual([]);
  expect(config.ignored).toEqual(['alpha']);
  updateMembership(config, ['alpha'], '恢复');
  expect(config.ignored).toEqual([]);
});

it('置顶、移除主仓库、恢复和清除副本均保留项目关联', () => {
  const dir = mkdtempSync(join(tmpdir(), 'gitpulse-lifecycle-'));
  const db = new Store(dir);
  try {
    const projects = ['a', 'b'].map(id => projectSchema.parse({ id, name: id, path: join(dir, id), common: '', branch: 'main', latest: '', refs: [], remote: '', link: id === 'a' ? '' : 'a' }));
    projects[0].ai = true;
    projects[0].deep = true;
    db.put('config', 'main', { ...db.config, overrides: { a: { merges: true }, b: { smart: true } } });
    saveProjects(db, projects);
    for (const p of projects)
      db.saveBatch(p.id, [{ hash: 'same', author: p.id, email: p.id, subject: 'test', ts: 1, merge: false, files: [], patch: '' }]);
    db.put('note', 'n', { id: 'n', pid: 'b', date: '2026-01-01', time: '12:00' });
    db.put('report', 'r', { id: 'r', body: '保留正文' });
    updateLifecycle(db, { action: 'pin', ids: ['a'] });
    expect(() => updateLifecycle(db, { action: 'remove', id: 'a', whole: false })).toThrow();
    updateLifecycle(db, { action: 'remove', id: 'a', successor: 'b', whole: false });
    expect(db.projects[0]).toMatchObject({ id: 'a', path: projects[1].path, pinned: 1, ai: false, deep: false });
    expect(db.notes[0].pid).toBe('a');
    expect(db.db.prepare('select author from commits where repo=?').get('a')?.author).toBe('b');
    expect(() => saveProjects(db, [projects[0]])).toThrow();
    updateLifecycle(db, { action: 'remove', id: 'a', whole: true });
    expect(db.projects).toHaveLength(0);
    updateLifecycle(db, { action: 'restore', id: 'a' });
    expect(db.projects).toHaveLength(1);
    updateLifecycle(db, { action: 'restore', id: 'b' });
    expect(db.projects).toHaveLength(2);
    updateLifecycle(db, { action: 'remove', id: 'a', whole: true });
    updateLifecycle(db, { action: 'purge', id: 'a' });
    expect(db.all('removed')).toHaveLength(0);
    expect(db.config.overrides).toEqual({});
    expect(db.db.prepare('select count(*) n from commits').get()?.n).toBe(0);
    expect(db.reports[0].body).toBe('保留正文');
    expect(db.notes).toHaveLength(1);
    expect(db.get('past-project', 'a')).toMatchObject({ name: 'a' });
  }
  finally {
    db.db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
