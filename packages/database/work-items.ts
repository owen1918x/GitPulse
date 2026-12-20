import type { Config, SavedWork, WorkAction, WorkFeedback, WorkItem } from '@gitpulse/shared';
import type { Store } from './index';
import { randomUUID } from 'node:crypto';
import { mergedPlan, retainedWorkTitle, savedWork, workFeedback, workOwner, workPlanLimit } from '@gitpulse/shared';
import { z } from 'zod';

const kind = 'personal-work';
const book = z.object({
  schema: z.literal(1),
  owner: z.string(),
  version: z.string(),
  items: z.array(savedWork),
  previous: z.array(savedWork).nullable(),
  feedback: z.array(workFeedback).default([]),
  previousFeedback: z.array(workFeedback).optional(),
});
type Book = z.infer<typeof book>;
export function readWork(store: Store, c: Config): Book {
  const owner = workOwner(c);
  const value = store.get(kind, owner);
  if (value === undefined)
    return { schema: 1, owner, version: '', items: [], previous: null, feedback: [] };
  const data = book.safeParse(value);
  if (!data.success || data.data.owner !== owner)
    throw new Error('无法读取工作事项版本，请检查备份或升级客户端');
  return data.data;
}

export function moveWorkDate(store: Store, key: string, date: string) {
  for (const raw of store.all(kind)) {
    const data = book.parse(raw);
    const refs = [...data.items, ...(data.previous ?? [])]
      .flatMap(item => item.refs)
      .filter(r => r.key === key);
    if (!refs.length)
      continue;
    for (const ref of refs) ref.date = date;
    store.put(kind, data.owner, { ...data, version: randomUUID() });
  }
}

export function forgetWorkSources(
  store: Store,
  remove: (ref: Pick<SavedWork['refs'][number], 'key' | 'pid'>) => boolean,
) {
  for (const raw of store.all(kind)) {
    const data = book.parse(raw);
    const affected = (h: WorkFeedback) => [h.id, h.other].some(key => remove({ key, pid: h.pid }));
    if (![...data.items, ...(data.previous ?? [])].some(item => item.refs.some(remove))
      && !data.feedback.some(affected) && !data.previousFeedback?.some(affected)) {
      continue;
    }
    data.feedback = data.feedback.filter(h => !affected(h));
    data.previousFeedback = undefined;
    data.previous = null;
    data.version = randomUUID();
    data.items = data.items
      .map(item =>
        item.refs.some(remove)
          ? { ...item, title: '', titleSource: undefined, plan: '', refs: item.refs.filter(r => !remove(r)) }
          : item,
      )
      .filter(item => item.refs.length);
    store.put(kind, data.owner, data);
  }
}

// Only explicitly selected proposals reach this point. One write and one undo snapshot.
export function applyWorkProposals(store: Store, data: Book, changes: { title: string, facts: WorkItem['facts'] }[]) {
  const used = new Set(data.items.flatMap(i => i.refs.map(r => r.key)));
  const added = changes.map(({ title, facts }) => {
    const refs = facts.map(({ key, pid, date, issue }) => {
      if (used.has(key))
        throw new Error('来源已经整理，请重新预览');
      used.add(key);
      return { key, pid, date, issue };
    });
    return savedWork.parse({
      id: randomUUID(),
      refs,
      titleSource: refs[0]?.key,
      title,
      pinned: 0,
      finished: 0,
      plan: '',
    });
  });
  saveWork(store, data, [...data.items, ...added]);
}

function saveWork(store: Store, data: Book, items: SavedWork[], feedback = data.feedback) {
  store.put(kind, data.owner, {
    ...data,
    version: randomUUID(),
    items,
    feedback,
    previous: data.items,
    previousFeedback: data.feedback,
  });
}

// Caller holds the same SQLite transaction that resolved the visible facts.
export function applyWork(
  store: Store,
  data: Book,
  views: WorkItem[],
  action: WorkAction,
  now: number,
  addedNote?: string,
  suggestion?: WorkFeedback,
) {
  if (action.type === 'undo') {
    if (!data.previous)
      throw new Error('没有可撤销的整理');
    store.put(kind, data.owner, {
      ...data,
      version: randomUUID(),
      items: data.previous,
      feedback: data.previousFeedback ?? [],
      previousFeedback: undefined,
      previous: null,
    });
    return;
  }
  if (action.type === 'resetRanking') {
    saveWork(store, data, data.items, data.feedback.map(h => ({ ...h, module: undefined })));
    return;
  }
  if ((action.type === 'accept' || action.type === 'reject') && !suggestion)
    throw new Error('建议已失效，请刷新后重试');
  if (action.type === 'reject') {
    saveWork(store, data, data.items, [...data.feedback, suggestion!]);
    return;
  }
  let feedback = suggestion ? [...data.feedback, suggestion] : data.feedback;
  const chosen = new Set<string>();
  function retain(id: string): SavedWork {
    const view = views.find(v => v.id === id);
    const existing = data.items.find(i => i.id === id);
    if (
      !view
      || chosen.has(id)
      || existing?.refs.some(r => !view.facts.some(f => f.key === r.key && r.pid === f.pid))
    ) {
      throw new Error('事项来源有变化，请刷新或恢复完整范围');
    }
    chosen.add(id);
    return {
      id: existing?.id ?? randomUUID(),
      title: existing?.title ?? '',
      titleSource: view.titleSource,
      plan: view.plan,
      pinned: view.pinned,
      finished: view.finished,
      refs: view.facts.map(({ key, pid, date, issue }) => ({ key, pid, date, issue })),
    };
  }
  if (action.type === 'reopen') {
    const saved = data.items.find(i => i.id === action.id);
    if (!saved?.finished || !views.some(v => v.id === action.id))
      throw new Error('该事项没有完成或已不可见');
    saveWork(store, data, data.items.map(i => (i === saved ? { ...i, finished: 0 } : i)));
    return;
  }
  const item = retain(action.id);
  const changed = [item];
  switch (action.type) {
    case 'rename':
      item.title = action.title;
      break;
    case 'pin':
      if (item.finished)
        throw new Error('请先重新打开事项');
      item.pinned = now;
      item.plan = action.plan;
      break;
    case 'unpin':
      item.pinned = 0;
      item.plan = '';
      break;
    case 'complete':
      item.finished = now;
      item.pinned = 0;
      item.plan = '';
      break;

    case 'accept':
    case 'merge': {
      const ids = Array.isArray(action.other) ? action.other : [action.other];
      const sources = [item, ...ids.map(retain)];
      if (sources.some(i => i.finished))
        throw new Error('请先重新打开事项');
      item.refs = sources.flatMap(i => i.refs);
      if (action.type === 'merge') {
        const keys = new Set(item.refs.map(r => r.key));
        feedback = feedback.map(h => keys.has(h.id) && keys.has(h.other) ? { ...h, accepted: true } : h);
      }
      const title = action.type === 'merge' ? action.title : undefined;
      item.title = title ?? retainedWorkTitle(sources);
      item.pinned = Math.max(...sources.map(i => i.pinned));
      item.plan = mergedPlan(sources);
      if (item.plan.length > workPlanLimit)
        throw new Error(`合并后下一步超过 ${workPlanLimit} 字，请先精简接续计划`);
      break;
    }
    case 'split': {
      const i = item.refs.findIndex(r => r.key === action.key);
      if (i < 0 || item.refs.length < 2)
        throw new Error('请选择同一事项中的来源');
      // A joint title or plan may contain context from the removed project.
      if (item.refs.some(ref => ref.pid !== item.refs[i].pid)) {
        item.title = '';
        item.plan = '';
      }
      if (item.titleSource === action.key)
        item.titleSource = undefined;
      feedback = feedback.map(h => h.id === action.key || h.other === action.key ? { ...h, accepted: false } : h);
      changed.push({
        id: randomUUID(),
        title: '',
        pinned: 0,
        plan: '',
        finished: 0,
        refs: item.refs.splice(i, 1),
      });
      break;
    }
    case 'note': {
      if (!addedNote || item.finished)
        throw new Error('请先重新打开事项');
      const note = store.get<{ date: string }>('note', addedNote);
      if (!note)
        throw new Error('记录已失效');
      item.refs.push({ key: `n:${addedNote}`, date: note.date, pid: action.pid });
      break;
    }
  }
  saveWork(store, data, [...data.items.filter(i => !chosen.has(i.id)), ...changed], feedback);
}
