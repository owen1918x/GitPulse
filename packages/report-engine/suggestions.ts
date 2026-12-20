import type { Row, WorkFact, WorkFeedback, WorkItem, WorkSuggestion } from '@gitpulse/shared';
import { createHash } from 'node:crypto';
import { briefCommit, evidenceFiles, suggestionTopic, workCommitKey } from '@gitpulse/shared';

export interface Candidate extends WorkSuggestion {
  pid: string
  module?: string
  previousKey?: string
}

function commonModule(a: Row, b: Row) {
  const paths = evidenceFiles(a);
  const other = new Set(evidenceFiles(b));
  const exact = paths.find(path => other.has(path));
  if (exact)
    return { path: exact, reason: '共同修改了同一文件' };
  const directory = (path: string) => path.split('/').slice(0, -1).join('/');
  const dirs = new Set([...other].map(directory));
  const dir = paths.map(directory).find(d => d.split('/').length >= 3 && dirs.has(d));
  return dir ? { path: `${dir}/`, reason: '改动在同一模块目录' } : undefined;
}

function followUp(rows: Row[], eligible: Map<string, WorkFact>) {
  const paths = new Map<string, Row[]>();
  for (const row of rows) {
    for (const path of evidenceFiles(row)) {
      const key = JSON.stringify([row.pid, path]);
      const list = paths.get(key) ?? [];
      list.push(row);
      paths.set(key, list);
    }
  }
  const result: WorkFact[][] = [];
  for (const pair of paths.values()) {
    if (pair.length !== 2)
      continue;
    const [first, next] = pair.sort((a, b) => a.ts - b.ts);
    if (next.ts <= first.ts || next.ts - first.ts > 900 || next.files.length !== 1 || !briefCommit(next.subject))
      continue;
    const a = eligible.get(workCommitKey(first));
    const b = eligible.get(workCommitKey(next));
    if (a?.issue && b)
      result.push([a, b]);
  }
  return result;
}

function preference(history: WorkFeedback[], module: string) {
  const votes = history.filter(h => h.module === module);
  if (votes.length < 2 || votes.some(h => h.accepted !== votes[0].accepted))
    return 0;
  // Without two disjoint pairs, either every pair shares a source or
  // the pairs form a triangle. Checking only the first pair misses AB, AC, BD.
  const first = votes[0];
  const keys = new Set(votes.flatMap(v => [v.id, v.other]));
  if (keys.size < 4 || [first.id, first.other].some(key => votes.every(v => v.id === key || v.other === key)))
    return 0;
  return first.accepted ? 1 : -1;
}

function ranked(candidate: Candidate, path: string | undefined, history: WorkFeedback[]) {
  if (!path)
    return { ...candidate, rank: 0 };
  // Keep existing same-day preferences and learn continuations independently.
  const scope = [candidate.pid, path];
  if (candidate.previousKey)
    scope.push('continuation');
  const module = createHash('sha256').update(JSON.stringify(scope)).digest('hex');
  const rank = preference(history, module);
  const why = rank ? ` · 同一模块多次${rank > 0 ? '采纳' : '拒绝'}，仅调整排序` : '';
  return { ...candidate, module, rank, reason: candidate.reason + why };
}

// A continuation is a choice between existing items. Only the latest fact
// supplies evidence, and feedback follows that fact even after a rename.
function continuations(items: WorkItem[], rows: Row[], date: string, last: string, history: WorkFeedback[]) {
  const groups = new Map<string, WorkItem[]>();
  for (const item of items) {
    const latest = item.facts[0];
    if (item.finished || (latest.date !== date && latest.date !== last))
      continue;
    const topic = suggestionTopic(latest.text);
    if (!topic)
      continue;
    const key = JSON.stringify([latest.pid, topic]);
    const group = groups.get(key) ?? [];
    group.push(item);
    groups.set(key, group);
  }
  const byKey = new Map(rows.filter(r => !r.reason).map(r => [workCommitKey(r), r]));
  const result: ReturnType<typeof ranked>[] = [];
  for (const group of groups.values()) {
    if (group.length !== 2)
      continue;
    const previous = group.find(i => i.facts[0].date === last);
    const current = group.find(i => i.facts[0].date === date);
    if (!previous || !current || current.facts.length !== 1 || current.id !== current.facts[0].key)
      continue;
    const [a] = previous.facts;
    const [b] = current.facts;
    const independent = previous.facts.length === 1 && previous.id === a.key;
    const retainedGroup = previous.facts.length > 1 && !previous.facts.some(f => f.key === previous.id);
    // Keep a detached singleton separate, but allow an accepted thread to continue tomorrow.
    if (previous.incomplete || !(independent || retainedGroup || previous.named || previous.pinned))
      continue;
    if (previous.facts.some(f => f.pid !== b.pid || f.issue))
      continue;
    const keys = new Set(previous.facts.map(f => f.key));
    if (history.some(h => !h.accepted && ((keys.has(h.id) && h.other === b.key) || (keys.has(h.other) && h.id === b.key))))
      continue;
    const left = byKey.get(a.key);
    const right = byKey.get(b.key);
    const shared = left && right ? commonModule(left, right) : undefined;
    if (a.hash && b.hash && !shared)
      continue;
    const basis = shared?.reason ?? '上次与今天提到了同一主题';
    result.push(ranked({
      id: previous.id,
      other: current.id,
      previousKey: a.key,
      pid: b.pid,
      reason: `「${suggestionTopic(a.text)}」 · ${basis}`,
    }, shared?.path, history));
  }
  return result.sort((a, b) => b.rank - a.rank);
}

export function suggestWork(items: WorkItem[], rows: Row[], date: string, history: WorkFeedback[], last?: string) {
  const byKey = new Map(rows.filter(r => !r.reason && r.date === date).map(r => [workCommitKey(r), r]));
  const buckets = new Map<string, WorkFact[]>();
  const eligible = new Map<string, WorkFact>();
  for (const item of items) {
    const [fact] = item.facts;
    // An explicit edit gives the item a persistent UUID. Never undo that decision.
    if (item.finished || item.facts.length !== 1 || item.id !== fact.key || fact.date !== date)
      continue;
    eligible.set(fact.key, fact);
    const topic = suggestionTopic(fact.text);
    if (!topic)
      continue;
    const key = JSON.stringify([fact.pid, topic]);
    const bucket = buckets.get(key) ?? [];
    bucket.push(fact);
    buckets.set(key, bucket);
  }
  const candidates: ReturnType<typeof ranked>[] = [];
  for (const bucket of [...buckets.values(), ...followUp([...byKey.values()], eligible)]) {
    if (bucket.length !== 2)
      continue;
    const [a, b] = bucket;
    if (history.some(h => !h.accepted && ((h.id === a.key && h.other === b.key) || (h.id === b.key && h.other === a.key))))
      continue;
    const left = byKey.get(a.key);
    const right = byKey.get(b.key);
    const shared = left && right ? commonModule(left, right) : undefined;
    if (a.hash && b.hash && !shared)
      continue;
    const basis = a.issue ? '后续短提交在 15 分钟内改动同一文件' : shared?.reason ?? '记录提到了同一主题';
    candidates.push(ranked({
      pid: a.pid,
      id: a.key,
      other: b.key,
      reason: `「${a.issue || suggestionTopic(a.text)}」 · ${basis}`,
    }, shared?.path, history));
  }
  candidates.sort((a, b) => b.rank - a.rank);
  return last && last < date ? [...continuations(items, rows, date, last, history), ...candidates] : candidates;
}
