import type { Commit, Filter } from '@gitpulse/shared';
import type { StatisticsQuery } from '../../apps/server/src/modules/statistics/statistics.schema';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Store } from '@gitpulse/database';
import { projectSchema } from '@gitpulse/shared';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { statisticsSchema } from '../../apps/server/src/modules/statistics/statistics.schema';
import { queryStatistics } from '../../apps/server/src/modules/statistics/statistics.service';

const filter: Filter = { from: '2026-01-01', to: '2026-12-31', ids: [], people: [], team: '', group: '', tag: '' };
const shared = 'src/shared.vue';
let store: Store;

function commit(repo: string, i: number): Commit {
  // Each repo has 21 files changed four times. The shared file ranks below
  // the local top 20, but first after combining the three repositories.
  const path = i < 3 ? shared : `src/${repo}/${i % 21}.ts`;
  return {
    hash: (i + 1).toString(16).padStart(40, '0'),
    ts: Date.UTC(2026, 0, i + 1 + (repo === 'c' && i < 3 ? 3 : 0), 20) / 1000,
    author: repo.toUpperCase(),
    email: `${repo}@example.test`,
    subject: `${i % 2 ? 'feat' : 'fix'}: ${repo} change ${i}`,
    merge: i === 87,
    files: [{ path, add: i + 1, del: 2, binary: false }],
    patch: (i === 86 ? 1 : i + 1).toString(16).padStart(40, '0'),
  };
}

function index(repo: string, batch: Commit[]) {
  const project = projectSchema.parse({
    id: repo,
    name: repo,
    path: repo,
    branch: 'main',
    latest: '',
    remote: '',
    common: '',
    refs: ['main'],
    signature: 'indexed',
  });
  store.saveBatch(repo, batch);
  store.activate(repo, new Set(batch.map(c => c.hash)), project);
}

beforeEach(() => {
  store = new Store(mkdtempSync(join(tmpdir(), 'gitpulse-aggregate-')));
  store.put('config', 'main', { zone: 'UTC', merges: false, smart: false });
  for (const repo of ['a', 'b', 'c'])
    index(repo, Array.from({ length: 88 }, (_, i) => commit(repo, i)));
});

afterEach(() => {
  store.db.close();
  rmSync(store.dir, { recursive: true, force: true });
});

function query(input: Partial<StatisticsQuery> = {}) {
  return queryStatistics(store, statisticsSchema.parse({ filter, limit: 50, ...input }));
}

// A read inside a transaction bypasses both persisted and in-memory results.
function check(input: Partial<StatisticsQuery> = {}) {
  let reference = '';
  store.transaction(() => {
    reference = JSON.stringify(query(input));
  });
  const result = query(input);
  expect(JSON.stringify(result)).toBe(reference);
  return result;
}

it('全年聚合保留跨仓同秒排序、全局高频文件、补丁来源和翻页边界', () => {
  const first = check();
  expect(first.total).toBe(264);
  expect(first.dimensions['高频文件'][shared]).toBe(9);
  expect(first.rows[3].duplicate).toBe(commit('a', 0).hash);
  for (const offset of [50, 100, 150, 250, 300])
    check({ offset });
  check({ summary: true });
  store.db.close();
  store.open();
  expect(check()).toEqual(first);
  check({ summary: true });
});

it('别名、时区、合并和项目忽略规则变化会刷新全年聚合', () => {
  check();
  store.put('config', 'main', {
    ...store.config,
    zone: 'Asia/Shanghai',
    merges: true,
    aliases: { 'a@example.test': { name: 'Alias', team: 'App', bot: false } },
  });
  expect(check().dimensions['人员贡献'].Alias).toBeGreaterThan(0);
  const project = store.projects.find(p => p.id === 'a')!;
  store.put('project', 'a', { ...project, ignore: shared });
  expect(check().dimensions['高频文件'][shared]).toBe(6);
  store.put('config', 'main', { ...store.config, ignore: shared });
  expect(check().dimensions['高频文件'][shared]).toBeUndefined();
  check({ summary: true });
});

it('新提交影响其他仓库的同名作者，回滚及外部写入后明细和汇总仍与全量扫描一致', () => {
  check();
  const batch = Array.from({ length: 88 }, (_, i) => commit('a', i));
  index('a', [...batch, { ...commit('a', 90), author: 'B', email: 'other@example.test' }]);
  const updated = check();
  expect(updated.total).toBe(265);
  expect(updated.dimensions['人员贡献']['B <b@example.test>']).toBeGreaterThan(0);
  check({ summary: true });
  const deactivate = 'update commits set active=0 where repo=?';
  store.db.exec('begin');
  try {
    store.db.prepare(deactivate).run('b');
    expect(query().total).toBe(177);
  }
  finally {
    store.db.exec('rollback');
  }
  expect(check()).toEqual(updated);
  const writer = new DatabaseSync(store.file);
  try {
    writer.prepare(deactivate).run('c');
  }
  finally {
    writer.close();
  }
  expect(check().total).toBe(177);
  expect(check({ summary: true }).metrics.raw).toBe(177);
});

it('仅失效发生索引变化的仓库，清空索引及恢复备份均清理派生表', () => {
  const list = () => store.db.prepare('select repo from stat_rollups order by repo').all().map(row => row.repo);
  check();
  expect(list()).toEqual(['a', 'b', 'c']);
  const copy = store.backup();
  store.db.prepare('update commits set active=0 where repo=\'b\'').run();
  expect(list()).toEqual(['a', 'c']);
  expect(check().total).toBe(176);
  store.restore(copy, true);
  expect(list()).toEqual([]);
  expect(check().total).toBe(264);
  store.clearIndex();
  expect(list()).toEqual([]);
  expect(check().total).toBe(0);
});

it('汇总先建、小范围、搜索、维度和人员过滤保持完整扫描口径', () => {
  check({ summary: true });
  check();
  check({ filter: { ...filter, ids: ['a', 'b'] } });
  check({ filter: { ...filter, people: ['A'] } });
  check({ filter: { ...filter, people: ['A'] }, summary: true });
  check({ filter: { ...filter, team: 'missing' } });
  check();
  check({ filter: { ...filter, to: '2026-01-10' } });
  check({ search: 'change 1' });
  check({ dimension: '文件类型', key: 'vue' });
  store.put('config', 'main', { ...store.config, smart: true });
  check();
});

it('超限维度回退，后续数据库变更可重新预聚合', () => {
  const many = Array.from({ length: 1600 }, (_, i) => ({
    path: `src/${'x'.repeat(700)}${i}.ts`,
    binary: false,
    add: 1,
    del: 0,
  }));
  index('d', [{ ...commit('d', 99), files: many }]);
  check();
  check({ offset: 100 });
  store.db.prepare('delete from commits where repo=\'d\'').run();
  check();
  expect(store.db.prepare('select count(*) as n from stat_rollups').get()?.n).toBe(4);
});
