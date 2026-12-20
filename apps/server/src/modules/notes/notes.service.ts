import type { Store } from '@gitpulse/database';
import type { Note } from '@gitpulse/shared';
import { randomUUID } from 'node:crypto';
import { forgetWorkSources, moveWorkDate } from '@gitpulse/database/work-items';

export function saveNote(store: Store, n: Note) {
  n.id ||= randomUUID();
  store.transaction(() => {
    const prev = store.get<Note>('note', n.id);
    if (prev && prev.pid !== n.pid)
      forgetWorkSources(store, r => r.key === `n:${n.id}`);
    else if (prev && prev.date !== n.date)
      moveWorkDate(store, `n:${n.id}`, n.date);
    store.put('note', n.id, n);
  });
  return n;
}

export function deleteNote(store: Store, id: string) {
  store.transaction(() => {
    forgetWorkSources(store, r => r.key === `n:${id}`);
    store.remove('note', id);
  });
}
