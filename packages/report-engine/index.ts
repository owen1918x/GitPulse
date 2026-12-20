import type { Store } from '@gitpulse/database';
import type { Filter, Metrics, Report, Stats } from '@gitpulse/shared';
import type { WorkReader } from './workday';
import { createHash, randomUUID } from 'node:crypto';
import { personalDay, reportScope as scope, workCommitKey } from '@gitpulse/shared';
import { selectNotes } from './notes';
import { progressHeading, progressLines, ProgressWriter, reportProgress } from './progress';

export { selectNotes };

export type Snapshot = Report & {
  details?: (string | number)[][]
  projectStats?: [string, Metrics][]
  dailyBase?: { commits: string[], notes: string[], header: string, mixedCommits?: string[] }
};
export { scope };
function metrics(m: Metrics) {
  return `有效提交 ${m.count} 次 · 变更 ${m.add + m.del} 行（新增 ${m.add}，删除 ${m.del}，净增 ${m.add - m.del}）· ${m.files} 个文件`;
}
function stripDailyHeader(body: string, header: string) {
  const generated = new Set(header.split('\n').filter(Boolean));
  const lines = body.split('\n');
  const start = lines.findIndex(line => line.startsWith('## ') && line !== '## 代码统计');
  return lines.filter((line, i) => (start >= 0 && i >= start) || !generated.delete(line)).join('\n');
}
function dailyContents(r: Snapshot) {
  const header = r.dailyBase?.header;
  // In edited drafts remove only known generated lines before the first content section.
  // In particular a Markdown quote may be a user's own risk assessment.
  const body = header
    ? stripDailyHeader(r.body, header)
    : r.body
        .replace(/^# .*\n/, '')
        .replace(/^> .*$/gm, '')
        .replace(/^## 代码统计$(?:\n(?!## ).*)*/gm, '');
  return [body.trim(), r.manual].filter(Boolean).join('\n\n');
}
export function fingerprint(store: Store, filter: Filter, data: Stats, date: string, noteIds?: Set<string>) {
  const c = store.config;
  const entries = data.rows.filter(r => r.date === date && !r.reason).map(r => [r.pid, r.hash, r.person, r.team, r.source, r.add, r.del, r.subject]);
  const projects = store.projects.filter(p => p.enabled).map(p => [p.id, p.link, p.name, p.group, p.tags, p.selected, p.ignore]);
  const notes = selectNotes(store, { ...filter, from: date, to: date }).filter(n => !noteIds || noteIds.has(n.id));
  return createHash('sha256').update(JSON.stringify([scope(filter), c.zone, c.smart, c.merges, c.bots, c.keep, c.ignore, c.aliases, c.groupBy, c.following, c.ignored, c.collections, c.rules, c.overrides, c.includeBots, c.meId, c.me, projects, entries, notes])).digest('hex');
}
export function confirmedDays(store: Store, filter: Filter, kind: string, data: Stats) {
  const days = new Map<string, Report>();
  if (!['周报', '月报'].includes(kind))
    return days;
  for (const r of store.reports) {
    const d = r.filter.from;
    if (
      r.kind === '日报'
      && r.state === '已确认'
      && d >= filter.from
      && d <= filter.to
      && scope(r.filter) === scope(filter)
      && !days.has(d)
      && r.fingerprint && r.fingerprint === fingerprint(store, filter, data, d)
      && dailyContents(r)
    ) {
      days.set(d, r);
    }
  }
  return days;
}
export function createReport(
  store: Store,
  stats: Stats,
  filter: Filter,
  kind: string,
  mode: string,
  aiText = '',
  reader?: WorkReader,
): Snapshot {
  const { from, to } = filter;
  const config = store.config;
  const projects = store.projects;
  const project = (pid: string) => projects.find(p => p.id === pid);
  const name = (pid: string) => project(pid)?.name || pid;
  const rows = stats.rows.filter(r => !r.reason);
  const series = createHash('sha256')
    .update(JSON.stringify([kind, from, to, scope(filter)]))
    .digest('hex');
  const version = 1 + store.latestReportVersion(series);
  const title = `工作${kind === '自定义' ? '报告' : kind} · ${from}${to === from ? '' : ` 至 ${to}`}`;
  const parts = [`# ${title}`];
  const used = new Set<string>();
  const refs: string[] = [];
  const projectStats: [string, Metrics][] = Object.entries(stats.projects).map(([pid, m]) => [
    name(pid),
    m,
  ]);
  const noCodeProjects = !projects.some(p => p.enabled);
  const notesOnlyNotice = mode === '事项' && noCodeProjects && stats.status === '不可用';
  if (notesOnlyNotice) {
    parts.push('> 未启用代码项目，代码统计不可用，提交数量未知。');
  }
  else if (stats.status === '不可用') {
    parts.push('> 统计数据不可用，提交数量未知。');
  }
  else {
    parts.push('## 代码统计', `${metrics(stats.metrics)} · ${stats.metrics.active} 个活跃项目`);
    if (!stats.metrics.count && stats.status === '完整')
      parts.push('暂无代码提交。');
    const detail = projectStats.filter(([, m]) => m.count).map(([n, m]) => `- ${n} · ${metrics(m)}`);
    if (detail.length)
      parts.push(detail.join('\n'));
  }
  if (stats.status !== '完整' && !notesOnlyNotice)
    parts.push(`> 数据状态：${stats.status}。请查看本地完整性提示。`);
  const header = parts.join('\n\n');
  if (mode !== '数据' && ['周报', '月报'].includes(kind)) {
    for (const [d, r] of [...confirmedDays(store, filter, kind, stats)].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const text = dailyContents(r);
      if (!text)
        continue;
      parts.push(`## ${d} · 已确认日报`, text);
      refs.push(`日报 ${d} V${r.version} ${r.id}`);
      used.add(d);
    }
  }
  const progress = new ProgressWriter();
  if (mode === '事项') {
    if (kind !== '日报' || !personalDay(filter, config, noCodeProjects))
      throw new Error('按事项仅适用于个人日报');
    const work = reportProgress(store, stats, filter, reader);
    const origins = new Set(work.flatMap(i => i.ordered.map(f => f.pid)));
    const [singleProject] = origins.size === 1 ? origins : [];
    let inSingles = false;
    for (const { item, ordered, summary, mixedHeading } of work) {
      const first = ordered[0];
      const lines = summary ? [{ pid: first.pid, text: summary }] : progressLines(ordered, item.named ? item.title : '', mixedHeading);
      const compact = !!summary || (!item.named && lines.length === 1 && first.text.includes(item.title));
      if (mixedHeading)
        progress.heading(`${mixedHeading} · ${name(first.pid)}`);
      else if (!compact)
        progress.heading(progressHeading(item, ordered));
      else if (!inSingles)
        progress.heading(singleProject ? `工作进展 · ${name(singleProject)}` : '工作进展');
      inSingles = compact;
      for (const line of lines) {
        const origin = line.pid && !mixedHeading && !(compact && singleProject) ? `${name(line.pid)} · ` : '';
        progress.bullet(origin, line);
      }
    }
    if (progress.text)
      parts.push(progress.text);
  }
  else if (mode === 'AI' && aiText) {
    parts.push('## 工作总结', aiText);
  }
  else if (mode !== '数据') {
    const groups = new Map<string, Set<string>>();
    for (const r of rows) {
      if (used.has(r.date))
        continue;
      const group = config.groupBy === '分组' ? project(r.pid)?.group : '';
      const label = group || name(r.pid);
      const entries = groups.get(label) || new Set<string>();
      entries.add(`- ${group ? `${name(r.pid)} · ` : ''}${r.subject}`);
      groups.set(label, entries);
    }
    for (const [label, entries] of groups) parts.push(`## ${label}`, [...entries].join('\n'));
  }
  const notes = selectNotes(store, filter)
    .filter(n => !used.has(n.date))
    .reverse();
  if (mode !== '数据' && notes.length) {
    if (mode !== '事项') {
      parts.push(
        '## 工作记录',
        notes
          .map(
            n =>
              `- ${from !== to ? `${n.date} ` : ''}${n.time} · ${n.pid ? `${name(n.pid)} · ` : ''}${n.category} · ${n.text.replace(/\r?\n/g, '\n  ')}`,
          )
          .join('\n'),
      );
    }
    refs.push(...notes.map(n => `工作记录 ${n.date} ${n.time} ${n.id}`));
  }
  const { zone, smart, merges, bots, keep, ignore, aliases, groupBy } = config;
  const rules = JSON.stringify({
    zone,
    smart,
    merges,
    bots,
    keep,
    ignore,
    aliases,
    groupBy,
    rules: config.rules,
    overrides: config.overrides,
    includeBots: config.includeBots,
    ignored: config.ignored,
    following: config.following,
    collections: config.collections,
    noteProjects: mode === '数据' ? [] : notes.map(({ id, pid }) => ({ id, pid })),
    projects: projects
      .filter(p => p.enabled && (!filter.ids.length || filter.ids.includes(p.link || p.id)))
      .map(({ id, name, selected, ignore, link }) => ({ id, name, selected, ignore, link })),
  });
  return {
    id: randomUUID(),
    series,
    version,
    title,
    body: parts.join('\n\n'),
    progressOmissions: progress.omissions.length ? progress.omissions : undefined,
    manual: '',
    time: Date.now(),
    state: '草稿',
    delivery: config.slack ? '待审核' : '未发送',
    target: '',
    filter,
    metrics: stats.metrics,
    warnings: stats.warnings,
    status: stats.status,
    rules,
    dailyBase: kind === '日报' && (stats.status === '完整' || noCodeProjects) && (mode === '提交' || mode === '事项')
      && personalDay(filter, config, noCodeProjects)
      ? { commits: rows.map(workCommitKey), notes: notes.map(n => n.id), header, mixedCommits: progress.displayedCommits.length ? progress.displayedCommits : undefined }
      : undefined,
    fingerprint: kind === '日报' ? fingerprint(store, filter, stats, from) : undefined,
    refs: [...refs, ...rows.map(r => `${name(r.pid)} ${r.hash}`)],
    kind,
    projectSources: Object.entries(stats.projects)
      .filter(([, m]) => m.count > 0)
      .map(([id, m]) => ({ id, name: name(id), count: m.count })),
    projectStats,
    details: rows.map(r => [
      r.date,
      name(r.pid),
      r.person,
      r.hash,
      r.subject,
      r.add,
      r.del,
      r.files.length,
    ]),
  };
}
export { exportFile, message } from './export';
