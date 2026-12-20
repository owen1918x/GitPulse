import type { Store } from '@gitpulse/database';
import type { Snapshot } from '@gitpulse/report-engine';
import { randomUUID } from 'node:crypto';

export function reportVersions(store: Store) {
  function lookup(id: string) {
    const r = store.get<Snapshot>('report', id);
    if (!r)
      throw new Error('找不到该报告');
    return r;
  }

  function edit(id: string, body: string, manual: string) {
    const base = lookup(id);
    const version
      = Math.max(...store.reports.filter(r => r.series === base.series).map(r => r.version)) + 1;
    const r = {
      ...base,
      id: randomUUID(),
      version,
      time: Date.now(),
      body,
      dailyBase: base.dailyBase && body !== base.body ? { ...base.dailyBase, mixedCommits: undefined } : base.dailyBase,
      progressOmissions: body === base.body ? base.progressOmissions : undefined,
      manual,
      state: '草稿',
      delivery: store.config.slack ? '待审核' : '未发送',
      target: '',
    };
    store.put('report', r.id, r);
    return r;
  }
  function transition(id: string, state: string) {
    const r = lookup(id);
    if (r.delivery === '发送中')
      throw new Error('正在发送');
    store.transaction(() => {
      if (state === '已确认') {
        for (const old of store.reports) {
          if (old.series === r.series && old.state === '已确认' && old.id !== id)
            store.put('report', old.id, { ...old, state: '已归档' });
        }
      }
      store.put('report', r.id, { ...r, state });
    });
    return { ok: true };
  }
  return { lookup, edit, transition };
}
