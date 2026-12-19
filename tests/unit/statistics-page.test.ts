import type { Commit, Filter, Project } from '@gitpulse/shared';
import type { StatisticsQuery } from '../../apps/server/src/modules/statistics/statistics.schema';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Store } from '@gitpulse/database';
import { ownCommits, sharedHistory, stats } from '@gitpulse/git-engine';
import { bucketFormatter } from '@gitpulse/git-engine/time-bucket';
import { projectSchema } from '@gitpulse/shared';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { buildApplication } from '../../apps/server/src/app';
import { saveProjects } from '../../apps/server/src/modules/projects/projects.service';
import { statisticsSchema } from '../../apps/server/src/modules/statistics/statistics.schema';
import { queryStatistics } from '../../apps/server/src/modules/statistics/statistics.service';

const filter: Filter = { from: '2026-06-01', to: '2026-06-02', ids: [], people: [], team: '', group: '', tag: '' };
let store: Store;
beforeEach(() => {
  store = new Store(mkdtempSync(join(tmpdir(), 'gitpulse-stats-')));
  store.put('config', 'main', { zone: 'UTC' });
});
afterEach(() => {
  if (store.db.isOpen)
    store.db.close();
  rmSync(store.dir, { recursive: true, force: true });
});

function commit(id: number, overrides: Partial<Commit> = {}): Commit {
  const hash = id.toString(16).padStart(40, '0');
  return {
    hash,
    ts: Date.UTC(2026, 5, 1, 12) / 1000,
    email: 'user@example.test',
    author: 'Dev',
    subject: `feat: change ${id}`,
    merge: false,
    files: [{ path: `src/${id}.ts`, add: 2, del: 1, binary: false }],
    patch: hash,
    ...overrides,
  };
}

function index(id: string, commits: Commit[], link = '') {
  const project = projectSchema.parse({
    id,
    name: id,
    path: id,
    branch: 'main',
    latest: '',
    remote: '',
    common: '',
    refs: ['main'],
    signature: 'test',
    link,
  });
  store.saveBatch(id, commits);
  store.activate(id, new Set(commits.map(c => c.hash)), project);
}

function query(input: Partial<StatisticsQuery> = {}) {
  return queryStatistics(store, statisticsSchema.parse({ filter, ...input }));
}

it('同秒同哈希跨项目稳定分页，关联副本优先主仓数据', () => {
  index('a', [commit(1), commit(3)]);
  index('b', [commit(1), commit(2)]);
  index('copy', [commit(1, { subject: '这个副本应排除' }), commit(4)], 'a');
  const full = stats(store, filter);
  expect(full.rows.map(r => [r.pid, r.source, r.subject])).toEqual([
    ['a', 'copy', 'feat: change 4'],
    ['a', 'a', 'feat: change 3'],
    ['b', 'b', 'feat: change 2'],
    ['a', 'a', 'feat: change 1'],
    ['b', 'b', 'feat: change 1'],
  ]);
  for (const offset of [0, 2, 4, 6]) {
    const result = query({ limit: 2, offset });
    expect(result.total).toBe(5);
    expect(result.rows).toEqual(full.rows.slice(offset, offset + 2));
    expect(result.metrics).toEqual(full.metrics);
  }
  expect(query({ filter: { ...filter, ids: ['copy'] } }).rows).toEqual(full.rows.filter(r => r.pid === 'a'));
});

it('跨页补丁以最早提交为依据，切换智能去重与保留规则后重算', () => {
  const first = commit(1);
  const copy = commit(9, { patch: first.patch });
  index('a', [copy, commit(5), first]);
  index('b', [commit(2, { patch: first.patch })]);
  const page = { limit: 1 };
  expect(query(page).rows[0]).toMatchObject({ hash: copy.hash, duplicate: first.hash, reason: '' });
  expect(query({ summary: true }).metrics.count).toBe(4);
  store.put('config', 'main', { ...store.config, smart: true });
  const result = query(page);
  expect(result.metrics.count).toBe(3);
  expect(result.total).toBe(4);
  expect(result.rows[0].reason).toContain('疑似重复');
  expect(query({ summary: true }).metrics).toEqual(result.metrics);
  expect(query({ ...page, search: '疑似重复' }).rows).toEqual(result.rows);
  expect(query({ ...page, dimension: '人员贡献', key: 'Dev' }).total).toBe(3);
  store.put('config', 'main', { ...store.config, keep: [copy.hash] });
  expect(query(page).rows[0].reason).toBe('');
  expect(query({ summary: true }).metrics.count).toBe(4);
});

it('高频文件同分按最近出现顺序截取，维度和搜索先过滤后分页，忽略项仅保留明细', () => {
  const hidden = commit(24, { files: [{ path: 'dist/ignored.js', add: 9, del: 2, binary: false }] });
  index('a', [...Array.from({ length: 23 }, (_, i) => commit(i + 1)), hidden]);
  const full = query();
  expect(full.rows[0]).toMatchObject({ reason: '无有效文件', files: [] });
  expect(full.dimensions['人员贡献']).toEqual({ Dev: 69 });
  expect(Object.keys(full.dimensions['高频文件'])).toEqual(Array.from({ length: 20 }, (_, i) => `src/${23 - i}.ts`));
  const hit = query({ dimension: '编程语言', key: 'TypeScript', search: 'CHANGE 2', offset: 2, limit: 2 });
  expect(hit.total).toBe(5);
  expect(hit.rows.map(r => r.hash)).toEqual([commit(21).hash, commit(20).hash]);
  expect(hit.dimensions).toEqual(full.dimensions);
  expect(hit.metrics).toEqual(full.metrics);
  expect(query({ dimension: '高频文件', key: 'src/1.ts' }).total).toBe(1);
  expect(query({ search: 'dist/ignored' }).total).toBe(0);
  expect(query({ search: '无有效文件' }).total).toBe(1);
});

it('同一筛选写入新提交后分页和摘要均刷新', () => {
  index('a', [commit(1)]);
  expect(query({ limit: 1 }).total).toBe(1);
  expect(query({ summary: true }).metrics.count).toBe(1);
  index('a', [commit(1), commit(2)]);
  expect(query({ limit: 1 }).rows[0].hash).toBe(commit(2).hash);
  expect(query({ summary: true }).metrics.count).toBe(2);
});

it('人员和日期过滤先于补丁判重，维度跨页聚合并遵守时区', () => {
  const first = commit(1);
  const late = commit(2, { ts: first.ts + 86400, patch: first.patch, email: 'other@example.test', author: 'Other' });
  const ignored = commit(3, { ts: late.ts + 1, merge: true, patch: first.patch });
  index('a', [ignored, late, first]);
  store.put('config', 'main', {
    ...store.config,
    zone: 'Asia/Shanghai',
    smart: true,
    aliases: { [late.email]: { name: 'Alias', team: 'api', bot: false } },
  });
  const whole = query({ limit: 1 });
  expect(whole.rows[0].reason).toBe(`合并提交 · 疑似重复 ${first.hash.slice(0, 10)}`);
  expect(whole.metrics.count).toBe(1);
  expect(whole.dimensions['提交时段']).toEqual({ '20时': 1 });
  expect(whole.dimensions['星期分布']).toEqual({ 一: 1 });
  for (const scope of [{ people: [late.email] }, { people: ['Alias'] }, { team: 'api' }, { from: filter.to }]) {
    const hit = query({ filter: { ...filter, ...scope }, dimension: '人员贡献', key: 'Alias' });
    expect(hit.total).toBe(1);
    expect(hit.rows[0]).toMatchObject({ hash: late.hash, duplicate: '', date: filter.to });
    expect(hit.dimensions['星期分布']).toEqual({ 二: 1 });
    expect(hit.dimensions['人员贡献']).toEqual({ Alias: 3 });
  }
});

it('流式分页保留同秒排序，补丁指向搜索结果和预取窗口外最早的有效提交', () => {
  const first = commit(2);
  index('a', [commit(9, { patch: first.patch }), first, commit(1, { patch: first.patch, merge: true }), commit(5)]);
  index('b', [commit(9), commit(5)]);
  const expected = stats(store, filter).rows;
  for (const [offset, row] of expected.entries())
    expect(query({ limit: 1, offset }).rows).toEqual([row]);
  expect(query({ search: 'change 9', limit: 1, offset: expected.findIndex(row => row.pid === 'a' && row.hash === commit(9).hash) }).rows[0].duplicate).toBe(first.hash);
});

it('事务回滚和外部连接写入不会污染明细与汇总缓存', () => {
  index('a', [commit(1)]);
  function check(count: number) {
    expect(query({ limit: 1 }).total).toBe(count);
    expect(query({ summary: true }).metrics.raw).toBe(count);
  }
  check(1);
  const sql = 'update commits set active=0';
  store.db.exec('begin');
  store.db.exec(sql);
  check(0);
  store.db.exec('rollback');
  check(1);
  const other = new DatabaseSync(store.file);
  try {
    other.exec(sql);
    check(0);
  }
  finally {
    other.close();
  }
});

it('本地时段与逐秒格式化一致，覆盖夏令时回退及非整刻时区边界', () => {
  for (const [timeZone, start] of [['America/New_York', '2026-11-01T05:45Z'], ['Asia/Kathmandu', '1985-12-31T18:20Z'], ['Africa/Monrovia', '1971-01-01T00:30Z']]) {
    const format = new Intl.DateTimeFormat('en-GB', { timeZone, hourCycle: 'h23', hour: '2-digit' });
    const hour = bucketFormatter(format);
    for (let i = 0; i < 3600; i += 11) {
      const ts = Date.parse(start) / 1000 + i;
      expect(hour(ts)).toBe(format.format(ts * 1000));
    }
  }
});

it('派生项目从上游同步的提交只计入上游，自己的提交照常统计', () => {
  index('base', [commit(1), commit(2), commit(5)]);
  index('fork', [commit(1), commit(2), commit(3), commit(4)]);
  store.put('project', 'fork', { ...store.get<object>('project', 'fork'), upstream: 'base' });
  const all = stats(store, filter);
  expect(all.metrics.count).toBe(5);
  expect(all.projects.base.count).toBe(3);
  expect(all.projects.fork.count).toBe(2);
  expect(query().metrics).toEqual(all.metrics);
  expect(query({ excluded: false }).total).toBe(5);
  expect(query({ summary: true }).metrics).toEqual(all.metrics);

  const onlyFork = { ...filter, ids: ['fork'] };
  expect(stats(store, onlyFork).metrics.count).toBe(2);
  const excluded = query({ filter: onlyFork, excluded: true });
  expect(excluded.rows.map(r => [r.hash.slice(-1), r.reason])).toEqual([['2', '同步自上游 base'], ['1', '同步自上游 base']]);

  store.put('project', 'base', { ...store.get<object>('project', 'base'), upstream: 'fork' });
  expect(stats(store, filter).metrics.count).toBe(7);
});

it('派生项目中 cherry-pick 自上游的提交按补丁标识排除，冲突改写后的提交仍计入', () => {
  index('base', [commit(1), commit(2)]);
  index('fork', [commit(11, { patch: commit(1).patch }), commit(12, { patch: 'resolved-conflict' }), commit(13)]);
  upstream('fork', 'base');
  const result = stats(store, filter);
  expect(result.projects.fork.count).toBe(2);
  expect(result.rows.find(r => r.pid === 'fork' && r.hash === commit(11).hash)?.reason).toBe('同步自上游 base');
  expect(query({ summary: true }).metrics).toEqual(result.metrics);
  expect(sharedHistory(store, filter)).toEqual([{ a: 'base', b: 'fork', count: 1 }]);
});

it('统计关联候选的独有提交：副本为零，二次开发的项目计入自己的提交', () => {
  index('h5', [commit(1), commit(2)]);
  index('h5-copy', [commit(3)], 'h5');
  index('clone', [commit(1), commit(2), commit(3)]);
  index('svip', [commit(1), commit(20, { patch: commit(2).patch }), commit(21), commit(22, { merge: true })]);
  expect(ownCommits(store, 'clone', 'h5')).toEqual({ own: 0, total: 3 });
  expect(ownCommits(store, 'svip', 'h5')).toEqual({ own: 1, total: 3 });
  expect(ownCommits(store, 'h5-copy', 'h5')).toEqual({ own: 1, total: 1 });

  store.put('project', 'h5', { ...store.get<object>('project', 'h5'), start: Date.UTC(2026, 5, 1, 13) / 1000 });
  expect(ownCommits(store, 'svip', 'h5')).toEqual({ own: 0, total: 0 });
  store.put('project', 'h5', { ...store.get<object>('project', 'h5'), signature: '' });
  expect(ownCommits(store, 'svip', 'h5')).toBeUndefined();
});

function upstream(id: string, base: string) {
  store.put('project', id, { ...store.get<object>('project', id), upstream: base });
}

it('上游关系成环时环上的关系失效，环外的派生项目仍按上游排除', () => {
  for (const id of ['a', 'b', 'c'])
    index(id, [commit(1)]);
  upstream('a', 'b');
  upstream('b', 'c');
  upstream('c', 'a');
  expect(stats(store, filter).metrics.count).toBe(3);
  upstream('a', 'b');
  upstream('b', 'c');
  upstream('c', 'b');
  expect(stats(store, filter).projects.a.count).toBe(0);
  expect(stats(store, filter).metrics.count).toBe(2);
});

it('上游索引不完整时提示覆盖不完整，长区间汇总与明细口径一致', () => {
  index('base', [commit(1), commit(2)]);
  index('fork', [commit(1), commit(2), commit(3)]);
  upstream('fork', 'base');
  const long = { ...filter, from: '2026-05-01', to: '2026-06-30' };
  expect(query({ filter: long, summary: true }).metrics).toEqual(stats(store, long).metrics);
  expect(stats(store, long).metrics.count).toBe(3);
  store.put('project', 'base', { ...store.get<object>('project', 'base'), start: Date.UTC(2026, 5, 2) / 1000 });
  expect(stats(store, filter).coverageIssues).toContainEqual(expect.objectContaining({ projectId: 'base', reason: expect.stringContaining('作为 fork 的上游，索引不完整') }));
});

it('跨项目相同提交按逻辑项目统计，副本先合并且遵守筛选范围', () => {
  index('a', [commit(1), commit(2)]);
  index('a-copy', [commit(1), commit(9)], 'a');
  index('b', [commit(1), commit(2), commit(3)]);
  index('c', [commit(3)]);
  expect(sharedHistory(store, filter)).toEqual(expect.arrayContaining([{ a: 'a', b: 'b', count: 2 }, { a: 'b', b: 'c', count: 1 }]));
  expect(sharedHistory(store, filter)).toHaveLength(2);
  expect(sharedHistory(store, { ...filter, ids: ['a', 'c'] })).toEqual([]);
});

it('保存项目时拒绝无效或成环的上游，副本不保留上游', () => {
  index('a', [commit(1)]);
  index('b', [commit(2)]);
  index('a-copy', [commit(3)], 'a');
  const project = (id: string, extra: object) => ({ ...store.get<object>('project', id), ...extra }) as Project;
  expect(() => saveProjects(store, [project('a', { upstream: 'missing' })])).toThrow('上游项目不存在');
  expect(() => saveProjects(store, [project('a', { upstream: 'a' })])).toThrow('上游项目不存在');
  expect(() => saveProjects(store, [project('a', { upstream: 'a-copy' })])).toThrow('上游项目不存在');
  saveProjects(store, [project('b', { upstream: 'a' })]);
  expect(() => saveProjects(store, [project('a', { upstream: 'b' })])).toThrow('上游关系不能成环');
  saveProjects(store, [project('a-copy', { upstream: 'b' })]);
  expect(store.get<Project>('project', 'a-copy')?.upstream).toBe('');

  store.remove('project', 'a');
  saveProjects(store, [project('b', { name: '改名仍可保存' })]);
  expect(store.get<Project>('project', 'b')).toMatchObject({ name: '改名仍可保存', upstream: '' });
});

it('排除或停用的关联副本不影响其余项目的分页', () => {
  index('a', [commit(1)]);
  index('b', [commit(2)]);
  index('copy', [commit(3)], 'a');
  const onlyB = { ...filter, ids: ['b'] };
  expect(query({ filter: onlyB }).rows).toEqual(stats(store, onlyB).rows);
  store.put('project', 'copy', { ...store.projects.find(p => p.id === 'copy'), enabled: false });
  expect(query().rows).toEqual(stats(store, filter).rows);
  expect(query().total).toBe(2);
});

it('组合人员集合与手选名单，跨项目规则只排除一次并保留原因', () => {
  index('a', [commit(1, { merge: true, subject: 'WIP: first' }), commit(2)]);
  index('b', [commit(3, { merge: true })]);
  const id = 'user@example.test';
  store.put('config', 'main', { ...store.config, collections: [{ id: 'g', name: '团队', members: [id] }], overrides: { b: { merges: true } }, rules: [{ name: '临时', enabled: true, field: '提交信息', match: '正则', pattern: '^wip:', projects: ['a'] }] });
  const scope = { ...filter, people: ['scope:collection:g', `id:${id}`], to: '2026-07-03' };
  const daily = query({ filter: scope, excluded: false });
  expect(daily.metrics).toMatchObject({ count: 2, raw: 3, active: 2 });
  expect(daily.rows).toHaveLength(2);
  expect(daily.dailyMetrics?.['2026-06-01']).toMatchObject({ count: 2, active: 2, add: 4 });
  const excluded = query({ filter: scope, excluded: true });
  expect(excluded.total).toBe(1);
  expect(excluded.rows[0].reason).toContain('合并提交 · 规则「临时」');
  expect(excluded.rows[0].matchedRules).toEqual([0]);
  expect(query({ filter: { ...scope, people: ['scope:collection:g'] }, summary: true }).metrics.count).toBe(2);
  expect(query({ filter: { ...scope, people: ['scope:collection:gone'] } }).metrics.raw).toBe(0);
  store.put('config', 'main', { ...store.config, ignored: [id] });
  expect(query({ filter: scope, summary: true }).metrics.count).toBe(0);
});

it('排除提交不作补丁基准，后续重复提交保留全部排除原因', () => {
  const first = commit(2);
  index('a', [commit(1, { merge: true, patch: first.patch }), first, commit(3, { subject: 'WIP', patch: first.patch })]);
  store.put('config', 'main', { ...store.config, smart: true, rules: [{ name: '临时', enabled: true, field: '提交信息', match: '包含', pattern: 'WIP', projects: [] }] });
  const excluded = query({ excluded: true });
  expect(excluded.total).toBe(2);
  expect(excluded.metrics).toMatchObject({ raw: 3, count: 1 });
  expect(excluded.rows[0]).toMatchObject({ duplicate: first.hash, reason: `规则「临时」 · 疑似重复 ${first.hash.slice(0, 10)}` });
});

it('移除项目保留索引但作者目录仅列出仍在项目中的身份', () => {
  index('a', [commit(1)]);
  index('b', [commit(2, { email: 'removed@example.test' }), commit(3, { author: 'A' })]);
  const removed = store.projects.find(p => p.id === 'b')!;
  store.put('removed', 'b', removed);
  store.remove('project', 'b');
  expect(query().people.map(p => [p.email, p.author])).toEqual([['user@example.test', 'Dev']]);
  store.remove('removed', 'b');
  store.put('project', 'b', removed);
  expect(query().people).toHaveLength(2);
});

it('规则预览按逻辑项目去重，主仓库停用后跳过其副本', async () => {
  index('a', [commit(1), commit(2, { subject: 'skip' })]);
  index('copy', [commit(1), commit(2), commit(3)], 'a');
  index('b', [commit(1)]);
  const { app } = await buildApplication(store, 47839, join(store.dir, 'web'));
  const headers = { 'host': '127.0.0.1:47839', 'x-gitpulse': '1' };
  async function preview(projects: string[]) {
    const payload = { name: '功能', enabled: true, field: '提交信息', match: '开头', pattern: 'feat', projects };
    const result = await app.inject({ method: 'POST', url: '/api/rule-preview', headers, payload });
    return result.json().count;
  }
  try {
    expect(await preview([])).toBe(3);
    expect(await preview(['a'])).toBe(2);
    store.put('project', 'a', { ...store.projects.find(p => p.id === 'a'), enabled: false });
    expect(await preview([])).toBe(1);
  }
  finally {
    await app.close();
  }
});

it('新增明细先按非零新增排序，再分页', () => {
  index('a', [commit(1), commit(2, { files: [{ path: 'a', add: 30, del: 0, binary: false }] }), commit(3, { files: [{ path: 'b', add: 0, del: 5, binary: false }] })]);
  expect(query({ sort: 'add', limit: 1, excluded: false }).rows[0].add).toBe(30);
  expect(query({ sort: 'add', limit: 1, offset: 1, excluded: false }).rows[0].add).toBe(2);
  expect(query({ sort: 'del', excluded: false }).total).toBe(2);
});

it('固定项目关联到其他主仓后暂停，改时间不能扩大 AI 授权', async () => {
  const { planScope, registerPlans, canRunAI } = await import('../../apps/server/src/modules/tasks/plan');
  const { configSchema } = await import('@gitpulse/shared');
  index('a', [commit(1)]);
  index('b', [commit(2, { email: 'new@example.test' })]);
  for (const p of store.projects)store.put('project', p.id, { ...p, ai: true });
  const c = configSchema.parse({ ...store.config, following: ['user@example.test'], plans: [{ name: '计划', id: 'df70dbbf-3e07-4cac-a035-410929103119', enabled: true, weekdays: false, time: '18:30', template: '日报', people: ['scope:following'], ids: ['a', 'b'], group: '', tag: '', team: '', ai: true }] });
  const scope = { ...filter, ids: ['a', 'b'], people: ['scope:following'] };
  registerPlans(store, c, store.config);
  store.put('config', 'main', c);
  const people = stats(store, scope).people;
  const id = c.plans[0].id;
  expect(canRunAI(store, id, planScope(store, c, scope, people), stats(store, scope).rows)).toBe(true);
  const personal = { ...scope, people: ['id:user@example.test'] };
  const me = { ...c, meId: 'user@example.test', me: 'Dev' };
  expect(canRunAI(store, id, planScope(store, me, personal, people), [])).toBe(false);
  expect(canRunAI(store, id, planScope(store, me, { ...personal, includeNotes: false }, people), [])).toBe(true);
  const next = structuredClone(c);
  next.following.push('new@example.test');
  next.plans[0].time = '19:30';
  registerPlans(store, next, c);
  expect(canRunAI(store, id, planScope(store, next, scope, people), [])).toBe(false);
  const disabled = structuredClone(c);
  disabled.plans[0].enabled = false;
  registerPlans(store, disabled, c);
  registerPlans(store, next, disabled);
  expect(canRunAI(store, id, planScope(store, next, scope, people), [])).toBe(false);
  next.ignored = ['user@example.test'];
  expect(planScope(store, next, { ...scope, people: ['id:user@example.test'] }, people).invalid).toBe(true);
  index('c', [commit(3)]);
  store.put('project', 'b', { ...store.get<object>('project', 'b'), link: 'c' });
  expect(planScope(store, c, scope, people).invalid).toBe(true);
});

it('人员集合与团队取交集，空范围不得回退全部', () => {
  index('one', [commit(1), commit(2, { email: 'b@example.test' })]);
  store.put('config', 'main', { ...store.config, aliases: { 'user@example.test': { name: '甲', team: '甲组', bot: false }, 'b@example.test': { name: '乙', team: '乙组', bot: false } } });
  expect(query({ filter: { ...filter, people: ['scope:team:乙组', 'id:user@example.test'] } }).metrics.count).toBe(0);
  expect(query({ filter: { ...filter, people: ['scope:team:乙组'] } }).metrics.count).toBe(1);
});

it('同名规则按原始位置定位，停用项和其他项目项不偏移，命中次数不重复扣减', () => {
  index('a', [commit(1)]);
  const rule = { name: '临时', field: '提交信息', match: '包含', pattern: 'feat', enabled: true, projects: [] };
  store.put('config', 'main', { ...store.config, rules: [{ ...rule, enabled: false }, rule, { ...rule, projects: ['b'] }, { ...rule, field: '作者', pattern: 'Dev' }] });
  const result = query({ excluded: true });
  expect(result.rows[0].matchedRules).toEqual([1, 3]);
  expect(result.metrics).toMatchObject({ raw: 1, count: 0 });
});
