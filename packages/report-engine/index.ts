import type { Store } from '@gitpulse/database';
import type { Filter, Metrics, Report, Stats } from '@gitpulse/shared';
import { createHash, randomUUID } from 'node:crypto';
import { includeWorkNotes } from '@gitpulse/shared';

export type Snapshot = Report & { details?: (string | number)[][], projectStats?: [string, Metrics][] };
export function scope(f: Filter) {
  return JSON.stringify([[...f.ids].sort(), [...f.people].sort(), f.team, f.group, f.tag, f.includeNotes]);
}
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
function metrics(m: Metrics) {
  return `有效提交 ${m.count} 次 · 变更 ${m.add + m.del} 行（新增 ${m.add}，删除 ${m.del}，净增 ${m.add - m.del}）· ${m.files} 个文件`;
}
function dailyContents(r: Report) {
  const body = r.body
    .replace(/^# .*\n/, '')
    .replace(/^> .*$/gm, '')
    .replace(/^## 代码统计$(?:\n(?!## ).*)*/gm, '');
  return [body.trim(), r.manual].filter(Boolean).join('\n\n');
}
export function fingerprint(store: Store, filter: Filter, data: Stats, date: string) {
  const c = store.config;
  const entries = data.rows.filter(r => r.date === date && !r.reason).map(r => [r.pid, r.hash, r.person, r.team, r.source, r.add, r.del, r.subject]);
  const projects = store.projects.filter(p => p.enabled).map(p => [p.id, p.link, p.name, p.group, p.tags, p.selected, p.ignore]);
  const notes = selectNotes(store, { ...filter, from: date, to: date });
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
  const version
    = 1 + Math.max(0, ...store.reports.filter(r => r.series === series).map(r => r.version));
  const title = `工作${kind === '自定义' ? '报告' : kind} · ${from}${to === from ? '' : ` 至 ${to}`}`;
  const parts = [`# ${title}`];
  const used = new Set<string>();
  const refs: string[] = [];
  const projectStats: [string, Metrics][] = Object.entries(stats.projects).map(([pid, m]) => [
    name(pid),
    m,
  ]);
  if (stats.status === '不可用') {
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
  if (stats.status !== '完整')
    parts.push(`> 数据状态：${stats.status}。请查看本地完整性提示。`);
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
  if (mode === 'AI' && aiText) {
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
    parts.push(
      '## 工作记录',
      notes
        .map(
          n =>
            `- ${from !== to ? `${n.date} ` : ''}${n.time} · ${n.pid ? `${name(n.pid)} · ` : ''}${n.category} · ${n.text.replace(/\r?\n/g, '\n  ')}`,
        )
        .join('\n'),
    );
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
