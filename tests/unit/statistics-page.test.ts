import type { Commit, Filter } from '@gitpulse/shared';
import type { StatisticsQuery } from '../../apps/server/src/modules/statistics/statistics.schema';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Store } from '@gitpulse/database';
import { stats } from '@gitpulse/git-engine';
import { bucketFormatter } from '@gitpulse/git-engine/time-bucket';
import { projectSchema } from '@gitpulse/shared';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { statisticsSchema } from '../../apps/server/src/modules/statistics/statistics.schema';
import { queryStatistics } from '../../apps/server/src/modules/statistics/statistics.service';

const filter: Filter = { from: '2026-06-01', to: '2026-06-02', ids: [], people: [], team: '', group: '', tag: '' };
let store: Store;
beforeEach(() => {
  store = new Store(mkdtempSync(join(tmpdir(), 'gitpulse-stats-')));
  store.put('config', 'main', { zone: 'UTC' });
});
afterEach(() => {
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
  expect(whole.rows[0].reason).toBe('合并提交');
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
