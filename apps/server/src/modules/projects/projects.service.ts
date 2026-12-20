import type { Store } from '@gitpulse/database';
import type { Project } from '@gitpulse/shared';
import { randomUUID } from 'node:crypto';
import { forgetWorkSources } from '@gitpulse/database/work-items';
import { resolveUpstream } from '@gitpulse/shared';
import { z } from 'zod';

export const lifecycleSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('pin'), ids: z.array(z.string().min(1)) }),
  z.object({ action: z.literal('remove'), id: z.string().min(1), successor: z.string().optional(), whole: z.boolean().default(false) }),
  z.object({ action: z.literal('restore'), id: z.string().min(1) }),
  z.object({ action: z.literal('purge'), id: z.string().min(1) }),
]);

export function pathKey(path: string) {
  const key = path.replaceAll('\\', '/').replace(/\/+$/, '');
  return /^[a-z]:/i.test(key) || key.startsWith('//') ? key.toLowerCase() : key;
}

function transferPrimary(store: Store, main: Project, next: Project) {
  // The primary ID is referenced by reports, filters, pins and project rules.
  // Move physical index rows together with their paths, keeping that ID stable.
  const temp = randomUUID();
  const update = store.db.prepare('update commits set repo=? where repo=?');
  update.run(temp, next.id);
  update.run(next.id, main.id);
  update.run(main.id, temp);
  const replacement = { ...main, path: next.path, branch: next.branch, common: next.common, latest: next.latest, remote: next.remote, refs: next.refs, selected: next.selected, sync: next.sync, last: next.last, start: next.start, error: next.error, signature: next.signature, ai: main.ai && next.ai, deep: main.ai && next.ai && main.deep && next.deep };
  store.put('project', main.id, replacement);
  store.remove('project', next.id);
  store.put('removed', next.id, { ...main, id: next.id, link: main.id, pinned: 0, ai: replacement.ai, deep: replacement.deep });
  for (const note of store.notes) {
    if (note.pid === next.id)
      store.put('note', note.id, { ...note, pid: main.id });
  }
}

export function updateLifecycle(store: Store, op: z.infer<typeof lifecycleSchema>) {
  store.transaction(() => {
    const active = store.projects;
    const removed = store.all<Project>('removed');
    if (op.action === 'pin') {
      const ranks = new Map(op.ids.map((id, i) => [id, i + 1]));
      if (ranks.size !== op.ids.length || op.ids.some(id => !active.some(p => p.id === id && !p.link)))
        throw new Error('置顶项目已变化，请刷新后重试');
      for (const p of active) {
        const pinned = ranks.get(p.id) ?? 0;
        if ((p.pinned ?? 0) !== pinned)
          store.put('project', p.id, { ...p, pinned });
      }
      return;
    }
    if (op.action === 'remove') {
      const p = active.find(p => p.id === op.id);
      if (!p)
        throw new Error('项目不存在');
      const copies = active.filter(q => q.link === p.id);
      if (!op.whole && copies.length) {
        const next = copies.find(q => q.id === op.successor);
        if (!next)
          throw new Error('请选择接替的主仓库');
        transferPrimary(store, p, next);
        return;
      }
      if (copies.length)
        store.put('removed-members', p.id, copies.map(q => q.id));
      for (const item of [p, ...copies]) {
        store.put('removed', item.id, item);
        store.remove('project', item.id);
      }
      return;
    }
    const old = removed.find(p => p.id === op.id);
    if (!old)
      throw new Error('已移除项目不存在');
    const members = store.get<string[]>('removed-members', old.id) ?? [];
    const items = removed.filter(p => p.id === old.id || (p.link === old.id && (op.action === 'purge' || members.includes(p.id))));
    store.remove('removed-members', old.id);
    if (op.action === 'restore' && old.link && !active.some(p => p.id === old.link && !p.link))
      throw new Error('请先恢复主仓库');
    const changed = new Set(items.map(p => p.id));
    for (const p of items) {
      if (op.action === 'restore') {
        if (active.some(q => pathKey(q.path) === pathKey(p.path) || q.id === p.id))
          throw new Error('路径已在使用，请核对当前项目');
        store.put('project', p.id, p);
      }
      else {
        store.db.prepare('delete from commits where repo=?').run(p.id);
        store.db.prepare('delete from stat_rollups where repo=?').run(p.id);
        store.put('retired-id', p.id, true);
        if (store.notes.some(n => n.pid === p.id))
          store.put('past-project', p.id, { id: p.id, name: p.name });
      }
      store.remove('removed', p.id);
    }
    if (op.action === 'purge') {
      forgetWorkSources(store, r => changed.has(r.pid));
      const config = store.config;
      for (const id of changed)
        delete config.overrides[id];
      config.rules = config.rules.filter(rule => !rule.projects.length || rule.projects.some(id => !changed.has(id))).map(rule => ({ ...rule, projects: rule.projects.filter(id => !changed.has(id)) }));
      store.put('config', 'main', config);
    }
  });
}

export function saveProjects(store: Store, list: Project[]) {
  const added: string[] = [];
  const changed: string[] = [];
  store.transaction(() => {
    const removed = store.all<Project>('removed');
    const pending = new Map([...store.projects, ...list].map(p => [p.id, p]));
    for (const p of list) {
      if (removed.some(q => p.id === q.id || pathKey(p.path) === pathKey(q.path)))
        throw new Error('该项目已移除，请先从已移除列表恢复');
      if (store.get('retired-id', p.id))
        throw new Error('该项目已清除，请重新扫描');
      if (p.link && (!pending.has(p.link) || pending.get(p.link)?.link))
        throw new Error('关联的主仓库不存在');
      const old = store.get<Project>('project', p.id);
      p.upstream = resolveUpstream([...pending.values()], p, old?.upstream);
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
