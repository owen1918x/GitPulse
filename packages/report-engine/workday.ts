import type { Store } from '@gitpulse/database';
import type { Filter, Stats, WorkView } from '@gitpulse/shared';
import { createHash } from 'node:crypto';
import { readWork } from '@gitpulse/database/work-items';
import { day, issueGroup, organizeWork, personalDay, workCommitKey, workIssue } from '@gitpulse/shared';
import { selectNotes } from './notes';
import { suggestWork } from './suggestions';

export type WorkReader = (store: Store, filter: Filter, summary?: boolean) => Stats;
export function readBoard(store: Store, f: Filter, stats: WorkReader, currentData?: Stats) {
  const c = store.config;
  if (!personalDay(f, c, !store.projects.some(p => p.enabled)))
    throw new Error('请选择本人和单日范围');
  const data = readWork(store, c);
  const today = day(Date.now(), c.zone);
  const live = today === f.from;
  const scoped = !!(f.ids.length || f.tag || f.group || f.includeNotes === false);
  const rows = (currentData ?? stats(store, f)).rows.filter(r => !r.reason && r.date === f.from);
  const notes = selectNotes(store, f);
  const current = new Set([
    ...rows.map(workCommitKey),
    ...notes.map(n => `n:${n.id}`),
  ]);
  const previousNotes
    = live && !scoped
      ? selectNotes(store, {
          ...f,
          from: '0001-01-01',
          to: day(Date.parse(f.from) - 86400000, 'UTC'),
        })
      : [];
  const dates = new Set<string>();
  const wanted = new Set<string>();
  const recent = new Set<string>();
  const spaces = new Map(store.projects.map(p => [p.id, p.issueSpace || '']));
  const issues = new Set(
    rows.flatMap((r) => {
      const issue = workIssue(r.subject);
      return issue ? [issueGroup(r.pid, issue, spaces.get(r.pid))] : [];
    }),
  );
  const matches = (r: { pid: string, issue?: string }) =>
    !!r.issue && issues.has(issueGroup(r.pid, r.issue, spaces.get(r.pid)));
  if (live && !scoped) {
    const prior = day(Date.parse(f.from) - 86400000, 'UTC');

    const limit = store.db
      .prepare('select min(ts) as first from commits where active=1')
      .get()
      ?.first;
    const first = typeof limit === 'number' ? day(limit * 1000, c.zone) : prior;
    // Grow only while the last seven active dates cannot be determined.
    let span = 28;
    let end = prior;
    while (end >= first) {
      const start = day(Date.parse(end) - (span - 1) * 86400000, 'UTC');
      for (const d of Object.keys(stats(store, { ...f, from: start, to: end }, true).daily))
        recent.add(d);
      for (const n of previousNotes) {
        if (n.date >= start)
          recent.add(n.date);
      }
      if (recent.size >= 7 || start <= first)
        break;
      end = day(Date.parse(start) - 86400000, 'UTC');
      span *= 2;
    }
    for (const n of previousNotes) recent.add(n.date);
    const window = [...recent].sort().slice(-7);
    const relevant = data.items.filter(
      t =>
        t.pinned || t.refs.some(r => current.has(r.key) || matches(r) || window.includes(r.date)),
    );
    for (const t of relevant) {
      for (const ref of t.refs) {
        if (ref.date < f.from) {
          if (ref.key.startsWith('c:'))
            dates.add(ref.date);
          wanted.add(ref.key);
        }
      }
    }
    if (rows.length) {
      for (const d of window) dates.add(d);
    }
  }
  const last = [...recent].sort().at(-1);
  if (last)
    dates.add(last);
  const activeWindow = [...recent].sort().slice(-7);
  for (const date of dates) {
    const past = { ...f, from: date, to: date };
    rows.push(
      ...stats(store, past).rows.filter(
        r =>
          !r.reason
          && (date === last || activeWindow.includes(date) || wanted.has(workCommitKey(r))),
      ),
    );
  }
  notes.push(...previousNotes.filter(n => n.date === last || wanted.has(`n:${n.id}`)));
  const organized = organizeWork(rows, notes, data, c.zone, activeWindow, spaces);
  // A finished item can be the last activity without being a candidate for reopening.
  const lastFact = last ? organized.flatMap(t => t.facts.filter(f => f.date === last)).sort((a, b) => b.time.localeCompare(a.time))[0] : undefined;
  const items = organized.filter(
    item =>
      item.facts.some(fact => fact.date === f.from)
      || (live
        && !scoped
        && (item.pinned
          || item.facts.some(fact => (!item.finished && fact.date === last) || matches(fact)))),
  );
  if (scoped || !live) {
    for (const t of items) {
      t.plan = '';
      t.pinned = 0;
    }
  }
  const candidates = live && !scoped && !currentData ? suggestWork(items, rows, today, data.feedback, last) : [];
  const version = createHash('sha256')
    .update(JSON.stringify([data.owner, data.version, items, f, candidates]))
    .digest('hex');
  const view: WorkView = {
    suggestions: candidates.map(({ id, other, reason }) => ({ id, other, reason })),
    hasRanking: live && !scoped && data.feedback.some(h => h.module),
    lastFact,
    items,
    version,
    editable: live && !scoped,
    canReopen: !scoped,
    canUndo: !!data.previous && !scoped && live,
  };
  return { data, view, candidates, rows };
}
