import type { Store } from '@gitpulse/database';
import type { Filter } from '@gitpulse/shared';
import { includeWorkNotes } from '@gitpulse/shared';

export function selectNotes(store: Store, f: Filter) {
  if (!includeWorkNotes(f, store.config, !store.projects.some(p => p.enabled)))
    return [];
  const projects = store.projects.filter(
    p =>
      p.enabled
      && (!f.group || f.group === p.group)
      && (!f.tag || p.tags.split(/[,，\s]+/).includes(f.tag))
      && (!f.ids.length || f.ids.includes(p.link || p.id)),
  );
  return store.notes.filter(
    n =>
      n.date >= f.from
      && n.date <= f.to
      && (n.pid ? projects.some(p => p.id === n.pid) : !(f.ids.length || f.tag || f.group)),
  );
}
