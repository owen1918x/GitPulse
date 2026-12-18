import type { Row } from '../../packages/shared/project';
import { expect, it } from 'vitest';
import { newestFirst } from '../../packages/git-engine/merge-rows';

function row(pid: string, ts: number, hash: string): Row {
  return {
    pid,
    ts,
    hash,
    source: pid,
    author: '',
    email: '',
    subject: '',
    files: [],
    patch: '',
    merge: false,
    person: '',
    team: '',
    reason: '',
    date: '',
    add: 0,
    del: 0,
    duplicate: '',
  };
}

it('多路归并与全局稳定排序后反转一致，包括空仓库与跨仓同秒同哈希', () => {
  const sources = Array.from({ length: 50 }, (_, i) =>
    Array.from({ length: i % 17 }, (_, n) => row(String(i), n % 5, (n % 13).toString(16))));
  const order = (a: Row, b: Row) => a.ts - b.ts || a.hash.localeCompare(b.hash);
  const expected = sources.flat().sort(order).reverse();
  expect([...newestFirst(sources.map(rows => rows.sort(order).reverse()))]).toEqual(expected);
  expect([...newestFirst([])]).toEqual([]);
});

it('提前结束只读取各仓首行并释放迭代器，读取异常也释放其他仓库', () => {
  const closed: string[] = [];
  function* source(name: string, fail = false) {
    try {
      if (fail)
        throw new Error('read failed');
      yield row(name, 1, 'a');
      throw new Error('extra read');
    }
    finally {
      closed.push(name);
    }
  }
  const rows = newestFirst([source('a'), source('b')]);
  expect(rows.next().value.pid).toBe('b');
  rows.return(undefined);
  expect(closed.sort()).toEqual(['a', 'b']);
  expect(() => newestFirst([source('c'), source('d', true)]).next()).toThrow('read failed');
  expect(closed.sort()).toEqual(['a', 'b', 'c', 'd']);
});
