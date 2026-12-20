import type { Store } from '@gitpulse/database';
import type { DailyAppend, DailyChanges, ProgressOmission, Row, Stats, WorkFact } from '@gitpulse/shared';
import type { Snapshot } from './index';
import type { ProgressText } from './progress';
import type { WorkReader } from './workday';
import { createHash } from 'node:crypto';
import { hasDailyHeader, personalDay, progressBodyStart, workCommitKey } from '@gitpulse/shared';
import { createReport, fingerprint, selectNotes } from './index';
import { noteLine, progressLines, ProgressWriter, repeatableSubject, reportProgress, reportText, reversal } from './progress';

const stale = '报告或来源已变化，请重新核对新增进展';

function empty(status: DailyChanges['status'], message = ''): DailyChanges {
  return { status, message, commits: 0, notes: 0, text: '', token: '' };
}

function groupedNotes(lines: ReturnType<typeof progressLines>, title: string) {
  return !!title && lines.length > 1 && lines.every(line => line.noteSource !== undefined && line.pid === lines[0].pid);
}

function additions(store: Store, report: Snapshot, data: Stats, original: Row[], skip: Set<string>) {
  const names = new Map(store.projects.map(p => [p.id, p.name]));
  const origin = (pid: string) => pid ? `${names.get(pid) || pid} · ` : '';
  const bullets = new Set(report.body.split('\n').filter(line => line.startsWith('- ')).map(line => line.slice(2)));
  // The original snapshot field also covers counted lines. Both layouts need
  // explicit provenance because the rendered bullet differs from the subject.
  const displayed = new Set(report.dailyBase?.mixedCommits);
  // A repeated title after a reversal can describe a reapplication. Keep it visible
  // even when the clock cannot establish the order of the two commits.
  const reversed = new Set(data.rows.filter(r => !r.reason && reversal(r.subject)).map(r => r.pid));
  const prior = new Set<string>();
  const oneProject = new Set(original.map(r => r.pid)).size === 1;
  const identity = (pid: string, subject: string) => JSON.stringify([pid, subject]);
  for (const row of original) {
    if (reversed.has(row.pid) || !repeatableSubject(row.subject))
      continue;
    const text = reportText(row.subject);
    if (displayed.has(workCommitKey(row)) || (oneProject && (bullets.has(row.subject) || bullets.has(text))) || bullets.has(origin(row.pid) + text))
      prior.add(identity(row.pid, row.subject));
  }

  const lines: { prefix: string, line: ProgressText, nested?: boolean }[] = [];
  const repeated: string[] = [];
  const add = (text: string) => lines.push({ prefix: '', line: { text } });
  const omit = (fact: WorkFact, protectedItem: boolean) => {
    if (skip.has(fact.key))
      return true;
    if (protectedItem || !fact.hash || !prior.has(identity(fact.pid, fact.text)))
      return false;
    repeated.push(origin(fact.pid) + fact.text);
    return true;
  };
  const work = reportProgress(store, data, report.filter, undefined, { omit, reversed });
  for (const { ordered, item, summary, protectedFromGrouping, mixedHeading } of work) {
    const first = ordered[0];
    if (summary) {
      add(origin(first.pid) + summary);
      continue;
    }
    if (protectedFromGrouping || ordered.some(f => f.hash)) {
      const name = item.named ? item.title : '';
      const progress = progressLines(ordered, name, mixedHeading);
      if (mixedHeading || groupedNotes(progress, name)) {
        add(origin(first.pid) + (mixedHeading || name));
        for (const line of progress)
          lines.push({ prefix: '', line, nested: true });
        continue;
      }
      for (const line of progress) {
        // If the label doubles as the user's title, it is no longer optional.
        const containsTitle = item.named && (line.noteSource ?? line.text).includes(item.title);
        const title = item.named && !containsTitle ? `${item.title} · ` : '';
        lines.push({ prefix: origin(line.pid) + title, line: containsTitle ? { text: line.text } : line });
      }
      continue;
    }
    for (const fact of ordered) {
      add(`${fact.time} · ${origin(fact.pid)}${noteLine(fact)}`);
    }
  }
  if (repeated.length)
    add(`${lines.length ? '另有 ' : ''}${repeated.length} 次提交与原稿同题，详见来源。`);
  const writer = new ProgressWriter();
  for (const { prefix, line, nested } of lines)
    writer.bullet(prefix, line, nested);
  return { writer, repeated };
}

function inspect(store: Store, report: Snapshot, data: Stats): DailyChanges & { omissions?: ProgressOmission[], displayedCommits?: string[] } {
  const { filter, dailyBase: base } = report;
  if (!base || !report.fingerprint)
    return empty('unsupported');
  if (data.status !== '完整' && store.projects.some(p => p.enabled))
    return empty('review', '当前统计不完整，请先检查同步状态。');
  const token = fingerprint(store, filter, data, filter.from);
  if (report.fingerprint === token)
    return empty('unchanged');

  const known = new Set(base.commits);
  const noteIds = new Set(base.notes);
  const active = data.rows.filter(r => !r.reason);
  const original = active.filter(r => known.has(workCommitKey(r)));
  // Recompute the original snapshot against current rules and current source values.
  // A missing, edited or reassigned source makes append unsafe.
  if (fingerprint(store, filter, { ...data, rows: original }, filter.from, noteIds) !== report.fingerprint)
    return empty('review', '原有来源、身份或统计规则已变化，请核对后重新生成。');

  const rows = active.filter(r => !known.has(workCommitKey(r)));
  const notes = selectNotes(store, filter).filter(n => !noteIds.has(n.id));
  if (!rows.length && !notes.length)
    return empty('review', '来源已变化，请核对后重新生成。');
  if (rows.length && !hasDailyHeader(report.body, base.header))
    return empty('review', '原统计区已编辑，无法安全替换。请保留原稿并重新生成。');

  const skip = new Set([...known, ...base.notes.map(id => `n:${id}`)]);
  const { writer, repeated } = additions(store, report, data, original, skip);
  const { text, omissions, displayedCommits } = writer;
  return {
    status: 'append',
    omissions,
    displayedCommits,
    repeated,
    message: '',
    token: createHash('sha256').update(JSON.stringify([report.id, report.body, report.manual, token, text, repeated, omissions, displayedCommits])).digest('hex'),
    commits: rows.length,
    notes: notes.length,
    text,
  };
}

type Edit = Omit<DailyAppend, 'id'>;
export function dailyUpdate(store: Store, report: Snapshot, stats: WorkReader): DailyChanges;
export function dailyUpdate(store: Store, report: Snapshot, stats: WorkReader, apply: Edit): Snapshot;
export function dailyUpdate(store: Store, report: Snapshot, stats: WorkReader, apply?: Edit) {
  const { filter, dailyBase } = report;
  if (!dailyBase || report.kind !== '日报' || report.state === '已归档' || report.delivery === '发送中'
    || !personalDay(filter, store.config, !store.projects.some(p => p.enabled))
    || store.latestReportVersion(report.series) !== report.version) {
    if (apply)
      throw new Error(stale);
    return empty('unsupported');
  }
  const data = stats(store, filter);
  const { omissions, displayedCommits, ...preview } = inspect(store, report, data);
  if (!apply)
    return preview;
  if (preview.status !== 'append' || preview.token !== apply.token)
    throw new Error(stale);

  // Refresh metrics, immutable detail rows, source references and the weekly reuse fingerprint.
  const next = createReport(store, data, filter, '日报', '提交');
  if (!next.dailyBase || next.series !== report.series)
    throw new Error(stale);
  // A notes-only append keeps the original body, including its mode-specific header.
  if (!preview.commits)
    next.dailyBase.header = dailyBase.header;
  const body = preview.commits ? next.dailyBase.header + report.body.slice(dailyBase.header.length) : report.body;
  const displayed = [...(dailyBase.mixedCommits ?? [])];
  if (apply.text === preview.text && displayedCommits)
    displayed.push(...displayedCommits);
  if (displayed.length)
    next.dailyBase.mixedCommits = displayed;
  next.title = report.title;
  next.body = `${body}\n\n## 补充进展 · V${next.version}\n\n${apply.text}`;
  next.manual = report.manual;
  if (hasDailyHeader(next.body, next.dailyBase.header)) {
    const combined = [...(report.progressOmissions ?? [])];
    if (apply.text === preview.text && omissions?.length) {
      const shift = next.body.length - apply.text.length - progressBodyStart(next.body, next.dailyBase.header.length);
      for (const [offset, label] of omissions)
        combined.push([shift + offset, label]);
    }
    next.progressOmissions = combined.length ? combined : undefined;
  }
  store.put('report', next.id, next);
  return next;
}
