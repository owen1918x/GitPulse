import { expect, it } from 'vitest';
import { buckets, defaultGrain } from '../../apps/web/src/views/dashboard/composables/buckets';

it('图表粒度边界与自然周、月、季度裁剪', () => {
  expect([1, 31, 32, 120, 121, 730, 731].map(defaultGrain)).toEqual(['日', '日', '周', '周', '月', '月', '季度']);
  const values = { '2026-11-18': 100, '2026-11-19': 9, '2026-11-23': 4, '2026-12-18': 17, '2026-12-19': 200 };
  const weekly = buckets('2026-11-19', '2026-12-18', '周', values, false);
  expect(weekly[0].label).toContain('裁剪');
  expect(weekly[1].label).not.toContain('裁剪');
  const partial = buckets('2026-11-19', '2026-12-18', '周', { '2026-11-26': 8 }, true);
  expect(partial[0]).toMatchObject({ key: '2026-11-23', end: '2026-11-29', value: 8, dates: ['2026-11-26'] });
  expect(partial[0].label).toContain('覆盖不完整');
  expect(partial[0].label).not.toContain('裁剪');
  expect(weekly[0]).toMatchObject({ key: '2026-11-19', end: '2026-11-22', value: 9 });
  expect(weekly.at(-1)).toMatchObject({ key: '2026-12-14', end: '2026-12-18', value: 17 });
  expect(buckets('2026-11-19', '2026-12-18', '月', values, false).map(g => g.value)).toEqual([13, 17]);
  expect(buckets('2026-11-19', '2026-12-18', '季度', values, false).map(g => g.value)).toEqual([30]);
  expect(buckets('2026-11-19', '2026-12-18', '日', values, true).map(g => g.value)).toEqual([9, 4, 17]);
});
