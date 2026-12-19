import type { Row } from '../../packages/shared/index';
import { expect, it } from 'vitest';
import { groupByProject } from '../../packages/shared/index';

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
