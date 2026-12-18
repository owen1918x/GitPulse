import type { Store } from '@gitpulse/database';
import type { Project } from '@gitpulse/shared';

export function saveProjects(store: Store, list: Project[]) {
  const added: string[] = [];
  const changed: string[] = [];
  store.transaction(() => {
    for (const p of list) {
      const old = store.get<Project>('project', p.id);
      if (old) {
        if (JSON.stringify(old.selected) !== JSON.stringify(p.selected) || (!old.enabled && p.enabled))
          changed.push(p.id);
        Object.assign(p, {
          last: old.last,
          error: old.error,
          start: old.start,
          signature: old.signature,
        });
      }
      else if (p.enabled) {
        added.push(p.id);
      }
      store.put('project', p.id, p);
    }
  });
  return [...added, ...changed];
}
