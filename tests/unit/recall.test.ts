import type { WorkFact, WorkItem } from '@gitpulse/shared';
import { findRecall, recallItems } from '@gitpulse/shared';
import { expect, it } from 'vitest';

const today = '2026-12-21';
const last = '2026-12-18';
function fact(key: string, time: string, date = last): WorkFact {
  return { pid: 'app', key, hash: key, text: key, time, date };
}
function item(id: string, ...facts: WorkFact[]): WorkItem {
  return { id, facts, title: id, pinned: 0, finished: 0, earlier: false, plan: '', reason: '' };
}

it('上次工作只取上一活跃日，按时间排序且排除已有入口、已结束和受限的事项', () => {
  const old = fact('旧回调', '12:00', '2026-12-17');
  const a = item('签名', fact('验签异常', '14:20'), old);
  const b = item('回调', fact('复核结果', '15:30'));
  const items = [
    a,
    b,
    item('更早', old),
    item('已接续', fact('已验证', '08:00', today), fact('联调', '17:10')),
    { ...item('置顶', fact('继续', '17:11')), pinned: 1 },
    { ...item('结束', fact('完成', '17:12')), finished: 1 },
    { ...item('受限', fact('混合', '17:13')), incomplete: true },
  ];
  const result = recallItems(items, last, today);
  expect(result.map(e => e.item.id)).toEqual(['回调', '签名']);
  expect(result[1].facts).toEqual([a.facts[0]]);
  expect(recallItems(items, today, today)).toEqual([]);
  expect(a.facts).toHaveLength(2);
});

it('搜索所有候选和非最新依据，词必须同时出现在同一来源，不能匹配计划或更早原文', () => {
  const rows = Array.from({ length: 25 }, (_, i) => item(String(i), fact(String(i), '17:00')));
  const target = item('退款', fact('修复', '16:00'), fact('AbC123', '09:20'), fact('更早记录', '23:40', '2026-12-17'));
  target.plan = '明日排查';
  const entries = recallItems([...rows, target], last, today);
  const lookup = (query: string) => findRecall(entries, query, () => '商城');
  expect(lookup('')).toHaveLength(26);
  expect(lookup('退款 商城 abc 09:20')[0].facts).toEqual([target.facts[1]]);
  for (const term of ['更早记录', '明日排查', '修复 abc'])
    expect(lookup(term)).toHaveLength(0);
});
