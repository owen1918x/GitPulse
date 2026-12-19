import type { Row } from '../../packages/shared/index';
import { expect, it } from 'vitest';
import { copyPairs, groupByProject, pairKey } from '../../packages/shared/index';

const row = (pid: string, hash: string, ts: number, add = 1, del = 0) => ({ pid, hash, ts, add, del }) as Row;

it('按项目分组，组按提交数排序，组内保留原顺序并汇总增删与时间跨度', () => {
  const { groups, shared } = groupByProject([
    row('b', 'h1', 300, 5, 1),
    row('a', 'h2', 250, 2),
    row('b', 'h3', 200, 3, 2),
    row('c', 'h4', 150),
    row('b', 'h5', 100, 1, 1),
    row('a', 'h6', 50),
  ], id => id);
  expect(groups.map(g => [g.pid, g.rows.map(r => r.hash)])).toEqual([
    ['b', ['h1', 'h3', 'h5']],
    ['a', ['h2', 'h6']],
    ['c', ['h4']],
  ]);
  expect(groups[0]).toMatchObject({ add: 9, del: 4, first: { hash: 'h5', ts: 100 }, last: { hash: 'h1', ts: 300 } });
  expect(shared).toEqual([]);
});

it('未关联副本中的相同提交只列一次，归入提交更多的项目并报告重叠', () => {
  const { rows, groups, shared } = groupByProject([
    row('svip', 'x1', 300),
    row('h5', 'x1', 300),
    row('h5', 'only', 250),
    row('svip', 'x2', 200),
    row('h5', 'x2', 200),
    row('k2', 'k', 100),
  ], id => id);
  expect(groups.map(g => [g.pid, g.rows.map(r => [r.hash, r.alsoIn])])).toEqual([
    ['h5', [['x1', ['svip']], ['only', []], ['x2', ['svip']]]],
    ['k2', [['k', []]]],
  ]);
  expect(shared).toEqual([{ main: 'h5', copies: ['svip'], count: 2 }]);
  expect(rows.map(r => `${r.pid}:${r.hash}`)).toEqual(['h5:x1', 'h5:only', 'h5:x2', 'k2:k']);
});

it('提交数相同时按项目名称决定主项目，结果稳定', () => {
  const rows = [row('乙', 'same', 10), row('甲', 'same', 10)];
  const label = (id: string) => ({ 甲: 'alpha', 乙: 'beta' })[id]!;
  expect(groupByProject(rows, label).groups.map(g => g.pid)).toEqual(['甲']);
  expect(groupByProject(rows.toReversed(), label).groups.map(g => g.pid)).toEqual(['甲']);
});

function repo(id: string, extra: Partial<{ remote: string, common: string, enabled: boolean, link: string, upstream: string }> = {}) {
  return { id, name: id, remote: '', common: '', enabled: true, link: '', upstream: '', ...extra };
}

it('疑似副本按远程地址、Git 目录或相同提交识别，提交多的项目作为主项目', () => {
  const projects = [repo('h5', { remote: 'github.com/a/h5' }), repo('svip', { remote: 'github.com/a/h5' }), repo('bi', { common: '/x/.git' }), repo('bi2', { common: '/x/.git' }), repo('app'), repo('fork')];
  const counts: Record<string, number> = { h5: 3, svip: 9, bi: 1, bi2: 1, app: 5, fork: 2 };
  expect(copyPairs(projects, [{ main: 'app', copies: ['fork'], count: 2 }], [], id => counts[id])).toEqual([
    { main: 'svip', copy: 'h5', reason: '远程地址相同', mergeable: true },
    { main: 'bi', copy: 'bi2', reason: '共用 Git 目录', mergeable: true },
    { main: 'app', copy: 'fork', reason: '包含相同提交', mergeable: true },
  ]);
  expect(copyPairs(projects, [], [], id => counts[id], id => id !== 'h5').map(p => p.copy)).toEqual(['bi2']);
});

it('已确认独立、已关联、未启用的项目不再提示，已有副本的项目只能作为主项目', () => {
  const projects = [repo('a', { remote: 'r' }), repo('b', { remote: 'r' }), repo('c', { remote: 's' }), repo('d', { remote: 's', link: 'x' }), repo('e', { remote: 'r', enabled: false }), repo('m', { remote: 't' }), repo('n', { remote: 't' }), repo('n-copy', { link: 'n' })];
  const pairs = copyPairs(projects, [], [pairKey('b', 'a')], id => ({ m: 10 })[id] ?? 0);
  expect(pairs).toEqual([{ main: 'n', copy: 'm', reason: '远程地址相同', mergeable: true }]);
  const derived = [repo('base'), repo('base-copy', { link: 'base' }), repo('fork', { upstream: 'base-copy' }), repo('fork2', { upstream: 'fork' })];
  expect(copyPairs(derived, [{ main: 'base', copies: ['fork', 'fork2'], count: 3 }], [], () => 0)).toEqual([]);
  const bothMains = [repo('x', { remote: 'r' }), repo('x2', { link: 'x' }), repo('y', { remote: 'r' }), repo('y2', { link: 'y' })];
  expect(copyPairs(bothMains, [], [], () => 0)).toEqual([{ main: 'y', copy: 'x', reason: '远程地址相同', mergeable: false }]);
});
