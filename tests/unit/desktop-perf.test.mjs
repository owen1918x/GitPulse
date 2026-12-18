import { expect, it } from 'vitest';
import { compare, median } from '../../scripts/desktop/compare.mjs';

it('桌面基准以中位数对比，拒绝无效或不等量样本', () => {
  expect(median([4, 100, 2, 1])).toBe(3);
  expect(median([5, 1, 3])).toBe(3);
  expect(() => median([])).toThrow();
  expect(() => median([Number.NaN])).toThrow();
  expect(() => compare({ launch: [] }, { launch: [{}] })).toThrow('数量不同');
});
