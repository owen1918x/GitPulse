import { expect, it } from 'vitest';
import { compareLarge } from '../../scripts/desktop/compare-large.mjs';
import { compare, median } from '../../scripts/desktop/compare.mjs';

it('桌面基准以中位数对比，拒绝无效或不等量样本', () => {
  expect(median([4, 100, 2, 1])).toBe(3);
  expect(median([5, 1, 3])).toBe(3);
  expect(() => median([])).toThrow();
  expect(() => median([Number.NaN])).toThrow();
  expect(() => compare({ launch: [] }, { launch: [{}] })).toThrow('数量不同');
});

it('大工作区对比拒绝样本数量、日期或完整响应摘要不一致', () => {
  const a = { date: '2026-12-18', switches: Array.from({ length: 6 }), queries: Array.from({ length: 3 }, () => ({ digest: 'a'.repeat(64) })) };
  const invalid = { ...a, date: '2026-02-30' };
  expect(() => compareLarge([invalid], [invalid])).toThrow('日期无效');
  const b = structuredClone(a);
  expect(() => compareLarge([a], [])).toThrow('数量不同');
  expect(() => compareLarge([a], [{ ...b, date: '2026-12-17' }])).toThrow('日期不同');
  b.queries[1].digest = 'b'.repeat(64);
  expect(() => compareLarge([a], [b])).toThrow('统计结果不一致');
});
