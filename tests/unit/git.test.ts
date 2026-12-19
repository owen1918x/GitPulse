import type { Filter, Project } from '@gitpulse/shared';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '@gitpulse/database';
import { diff, scan, stats, sync, workspace } from '@gitpulse/git-engine';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { normalizeRemote } from '../../packages/git-engine/git';

let root: string, repo: string, db: Store;
async function tick() {}
const f: Filter = {
  from: '2024-01-01',
  to: '2024-01-02',
  ids: [],
  people: [],
  group: '',
  tag: '',
  team: '',
};
function env(date = '2024-01-01T18:00:00Z') {
  return {
    ...process.env,
    GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_DATE: date,
    GIT_AUTHOR_NAME: 'Tester',
    GIT_AUTHOR_EMAIL: 'Test@Example.Com',
    GIT_COMMITTER_NAME: 'ci',
    GIT_COMMITTER_EMAIL: 'ci@test',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: join(root, 'none'),
  };
}
function git(...args: string[]) {
  return execFileSync('git', args, {
    cwd: repo,
    env: env(),
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
}
function commit(name: string, content: string | Buffer, subject: string) {
  writeFileSync(join(repo, name), content);
  git('add', '--', name);
  git('commit', '-m', subject);
  return git('rev-parse', 'HEAD');
}
async function project() {
  const [p] = await scan([repo, repo]);
  expect(p).toBeDefined();
  db.put('project', p.id, p);
  return p;
}
const reload = (p: Project) => db.get<Project>('project', p.id)!;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'gitpulse-'));
  repo = join(root, '测试 repo');
  mkdirSync(repo);
  git('init', '-b', 'main');
  db = new Store(join(root, 'database'));
  db.put('config', 'main', { zone: 'Asia/Shanghai', since: '0' });
});
afterEach(() => {
  db.db.close();
  rmSync(root, { recursive: true, force: true });
});

it('filters files, counts binary changes and timezones, preserves worktrees and indexes incrementally', async () => {
  const h = commit('中文 a.txt', 'foo\nbar\n', '功能');
  commit('中文 a.txt', 'foo\nhello\n', '变更');
  commit('package-lock.json', '{}', '锁文件');
  commit('pic.png', Buffer.from([0, 0, 1, 0, 0]), '图片');
  const p = await project();
  writeFileSync(join(repo, 'temp'), 'a');
  await sync(db, p, tick);
  const one = stats(db, f);
  expect(stats(db, f, true)).toEqual({ ...one, rows: [] });
  expect(stats(db, f, true, '01:59:59').metrics.count).toBe(0);
  expect(stats(db, f, true, '02:00:00').metrics.count).toBe(3);
  expect(stats(db, { ...f, to: '2024-01-03' }, false, '00:00:00').metrics.count).toBe(3);
  expect(() => stats(db, f, true, '24:00:00')).toThrow('对比时刻无效');
  expect(one.metrics).toEqual({ count: 3, raw: 4, files: 2, touches: 3, add: 3, del: 1, active: 1 });
  expect(one.daily).toEqual({ '2024-01-02': 4 });
  expect(one.people[0].email).toBe('test@example.com');
  expect(one.rows.find(r => r.hash === h)?.subject).toBe('功能');
  expect(await workspace(p)).toContain('temp');
  expect(await diff(p, h)).toContain('+foo');
  expect(stats(db, { ...f, to: f.from }).metrics.raw).toBe(0);
  const second = reload(p);
  await sync(db, second, tick);
  expect(stats(db, f)).toEqual(one);
  git('reset', '--soft', 'HEAD~1');
  await sync(db, reload(p), tick);
  expect(stats(db, f).metrics.raw).toBe(3);
  await sync(db, reload(p), tick, true);
  expect(stats(db, f).metrics.raw).toBe(3);
}, 30000);

it('loads unfetched remote branches in a single-branch clone, retains history on failures', async () => {
  const upstream = repo;
  commit('a', 'main', 'main');
  git('switch', '-c', 'colleague');
  commit('b', 'remote', 'remote');
  git('switch', 'main');
  const clone = join(root, 'clone');
  git('clone', '--single-branch', '--branch', 'main', upstream, clone);
  repo = clone;
  const p = await project();
  expect(p.remote).toBeTruthy();
  expect(p.refs).not.toContain('refs/remotes/origin/colleague');
  await sync(db, p, tick);
  expect(reload(p).refs).toContain('refs/remotes/origin/colleague');
  expect(git('branch', '--list', 'colleague')).toBe('');
  expect(stats(db, f).metrics.raw).toBe(2);
  const selected = { ...reload(p), selected: ['refs/heads/main'] };
  db.put('project', p.id, selected);
  await sync(db, selected, tick);
  expect(stats(db, f).metrics.raw).toBe(1);
  git('remote', 'set-url', 'origin', join(root, 'missing'));
  await sync(db, reload(p), tick);
  expect(stats(db, f).status).toBe('部分完整');
  expect(stats(db, f).metrics.raw).toBe(1);
}, 30000);

it('detects cherry picks, excludes merges, supports manual restore and links copies', async () => {
  commit('root', 'abc\n', 'root');
  git('switch', '-c', 'feat');
  const pick = commit('new', 'abc\n', 'new feature');
  git('switch', 'main');
  commit('other', 'xyz', 'other');
  git('cherry-pick', pick);
  git('merge', '--no-ff', 'feat', '-m', 'merge');
  const p = await project();
  await sync(db, p, tick);
  const initial = stats(db, f);
  expect(initial.metrics.raw).toBe(5);
  expect(initial.metrics.count).toBe(4);
  const duplicate = initial.rows.find(r => r.duplicate);
  expect(duplicate).toBeDefined();
  db.put('config', 'main', {
    ...db.config,
    smart: true,
    aliases: { 'test@example.com': { name: '我', team: 'a', bot: false } },
  });
  expect(stats(db, { ...f, people: ['我'] }).metrics.count).toBe(3);
  db.put('config', 'main', { ...db.config, keep: [duplicate!.hash] });
  expect(stats(db, f).metrics.count).toBe(4);
  const second = join(root, 'worktree');
  git('worktree', 'add', second, '-b', 'extra');
  const [copy] = await scan([second]);
  expect(copy.common).toBe(p.common);
  copy.link = p.id;
  db.put('project', copy.id, copy);
  await sync(db, copy, tick);
  expect(stats(db, f).metrics.raw).toBe(5);
}, 30000);

it('does not leak credentials in normalized remote addresses', () => {
  expect(normalizeRemote('https://name:password@host/a.git?token=s')).toBe('host/a');
  expect(normalizeRemote('git@host:a.git')).toBe('host/a');
});
it('migrates version 1, backs up before migration and restores without enabling automation', () => {
  db.put('config', 'main', {
    ...db.config,
    auto: true,
    autoAI: true,
    syncEvery: 5,
    slack: true,
    retain: 1,
  });
  db.db.exec(
    'DROP INDEX authors_active; CREATE INDEX authors ON commits(email,author); PRAGMA user_version=1',
  );
  db.db.close();
  db = new Store(join(root, 'database'));
  expect(db.list()).toHaveLength(1);
  const backup = db.list()[0];
  db.put('note', 'temporary', { id: 'temporary' });
  expect(db.restore(backup, false)).toBeTruthy();
  expect(db.get('note', 'temporary')).toBeTruthy();
  db.restore(backup, true);
  expect(db.get('note', 'temporary')).toBeUndefined();
  expect(db.config).toMatchObject({ auto: false, autoAI: false, syncEvery: 0, slack: false });
  expect(db.db.prepare('pragma user_version').get()?.user_version).toBe(3);
});

it('serializes shared ref-store updates and keeps concurrent display edits', async () => {
  commit('foo', 'bar', 'first');
  const p = await project();
  const calls: string[] = [];
  await Promise.all(
    [1, 2].map(n =>
      sync(db, p, async (m) => {
        if (m === '检查项目')
          calls.push(`start${n}`);
        if (m.startsWith('更新索引')) {
          calls.push(`apply${n}`);
          db.put('project', p.id, { ...reload(p), name: 'new name' });
        }
      }),
    ),
  );
  expect(calls).toEqual(['start1', 'apply1', 'start2']);
  expect(reload(p).name).toBe('new name');
  expect(stats(db, f).metrics.count).toBe(1);
}, 30000);

it('counts tracked renames without line churn, and preserves the last snapshot on cancellation', async () => {
  commit('old', 'abc\n', 'init');
  git('mv', 'old', 'new');
  git('commit', '-m', 'rename');
  const p = await project();
  await sync(db, p, tick);
  expect(stats(db, f).metrics.add).toBe(1);
  expect(stats(db, f).metrics.del).toBe(0);
  commit('third', 'content', 'third');
  await expect(
    sync(
      db,
      reload(p),
      async (message) => {
        if (message.startsWith('更新索引'))
          throw new Error('取消');
      },
      true,
    ),
  ).rejects.toThrow('取消');
  expect(stats(db, f).metrics.count).toBe(2);
  expect(stats(db, f).status).toBe('部分完整');
  await sync(db, reload(p), tick);
  expect(stats(db, f).metrics.count).toBe(3);
  expect(stats(db, f).status).toBe('完整');
  db.put('config', 'main', { ...db.config, bots: 'test*' });
  expect(stats(db, f).metrics.count).toBe(0);
  expect(stats(db, { ...f, people: ['test@example.com'] }).metrics.count).toBe(0);
  db.put('config', 'main', { ...db.config, includeBots: true });
  expect(stats(db, f).metrics.count).toBe(3);
}, 30000);

it('distinguishes empty history from missing coverage and stale repositories', async () => {
  const p = await project();
  expect(stats(db, f).status).toBe('不可用');
  await sync(db, p, tick);
  expect(stats(db, f).metrics.count).toBe(0);
  expect(stats(db, f).status).toBe('完整');
  commit('tracked', 'line', 'first');
  db.put('config', 'main', { ...db.config, since: '2024-01-02' });
  await sync(db, reload(p), tick, true);
  expect(stats(db, f).status).toBe('部分完整');
  expect(stats(db, f).coverageIssues).toMatchObject([{ projectId: p.id, kind: 'range' }]);
  expect(stats(db, f).metrics.count).toBe(1);
  expect(stats(db, { ...f, to: f.from }).status).toBe('不可用');
  rmSync(repo, { recursive: true });
  await expect(sync(db, reload(p), tick)).rejects.toThrow('失效');
  expect(stats(db, f).coverageIssues).toContainEqual(expect.objectContaining({ projectId: p.id, kind: 'source' }));
  expect(stats(db, f).metrics.count).toBe(1);
}, 30000);
