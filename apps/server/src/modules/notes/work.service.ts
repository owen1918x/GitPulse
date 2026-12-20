import type { Store } from '@gitpulse/database';
import type { Filter, WorkAction } from '@gitpulse/shared';
import { randomUUID } from 'node:crypto';
import { applyWork } from '@gitpulse/database/work-items';
import { stats } from '@gitpulse/git-engine';
import { readBoard } from '@gitpulse/report-engine/workday';
import { formatInTimeZone } from 'date-fns-tz';

export function changeWork(store: Store, filter: Filter, version: string, action: WorkAction) {
  const { data, view, candidates } = readBoard(store, filter, stats);
  if (
    (!view.editable && !(view.canReopen && action.type === 'reopen'))
    || version !== view.version
  ) {
    throw new Error('请回到本人今日全部项目并刷新后重试');
  }
  const candidate = action.type === 'accept' || action.type === 'reject'
    ? candidates.find(c => c.id === action.id && c.other === action.other)
    : undefined;
  const suggestion = candidate && {
    id: candidate.previousKey ?? candidate.id,
    other: candidate.other,
    pid: candidate.pid,
    accepted: action.type === 'accept',
    module: candidate.module,
  };
  const now = Date.now();
  store.transaction(() => {
    let id: string | undefined;
    if (action.type === 'note') {
      if (action.pid && !store.projects.some(p => p.id === action.pid && p.enabled))
        throw new Error('关联项目不可用');
      id = randomUUID();
      store.put('note', id, {
        id,
        pid: action.pid,
        date: filter.from,
        time: formatInTimeZone(now, store.config.zone, 'HH:mm'),
        text: action.text,
        category: '其他',
      });
    }
    applyWork(store, data, view.items, action, now, id, suggestion);
  });
}
