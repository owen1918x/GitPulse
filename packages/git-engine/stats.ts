import type { Store } from '@gitpulse/database';
import type { Change, Filter, Project, Row, Stats } from '@gitpulse/shared';
import { bounds, day, names, pairKey, personId, upstreamCycle, zero } from '@gitpulse/shared';
import { Minimatch } from 'minimatch';
import { compareRows, newestFirst } from './merge-rows';
import { compileRule, resolvePeople } from './rules';
import { bucketFormatter } from './time-bucket';

function patchKey(row: Row) {
  return `${row.pid}:${row.patch}`;
}

function matcher(source: string) {
  const globs = source
    .split(/\r?\n/)
    .map(i => i.trim())
    .filter(Boolean)
    .map((s) => {
      const rule = s.replaceAll('\\', '/').replace(/\/$/, '/**');
      return new Minimatch(
        rule.startsWith('/')
          ? rule.slice(1)
          : rule.includes('/') && !rule.startsWith('**/')
            ? `**/${rule}`
            : rule,
        { dot: true, nocase: true, matchBase: true, nocomment: true, nonegate: true },
      );
    });
  const memo = new Map<string, boolean>();
  return (path: string) => {
    const cached = memo.get(path);
    if (cached !== undefined)
      return cached;
    const result = globs.some(g => g.match(path));
    if (memo.size < 50000)
      memo.set(path, result);
    return result;
  };
}

function authors(store: Store) {
  // Seek straight to the next email in the covering index. Grouping over
  // every commit on each page load is much costlier than one seek per author.
  const list: [string, string][] = [];
  const visible = store.db.prepare('select 1 from entries where kind=\'removed\' limit 1').get()
    ? 'active=1 and repo not in (select id from entries where kind=\'removed\')'
    : 'active=1';
  const next = store.db.prepare(
    `select email,author from commits where ${visible} and email>? order by email,author limit 1`,
  );
  let row = store.db
    .prepare(`select email,author from commits where ${visible} order by email,author limit 1`)
    .get();
  while (row) {
    list.push([String(row.email), String(row.author)]);
    row = next.get(row.email);
  }
  return list;
}

const summaries = new WeakMap<Store['db'], Map<string, Stats>>();
// Return true only for retained rows. Their duplicate field is finalized after the scan.
type Visitor = (row: Row) => boolean;
export function visitStats(store: Store, filter: Filter, visit: Visitor, cutoffTime?: string) {
  validateCutoff(cutoffTime);
  return calculate(store, filter, { summary: false, cutoffTime, visit });
}
function validateCutoff(cutoffTime?: string) {
  if (cutoffTime !== undefined && !/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(cutoffTime))
    throw new Error('对比时刻无效');
}
function inScope(p: Project, primary: Project, filter: Filter, selected: Set<string>) {
  return p.enabled
    && primary.enabled
    && (!selected.size || selected.has(names(p)))
    && (!filter.group || primary.group === filter.group)
    && (!filter.tag || primary.tags.split(/[,，\s]+/).includes(filter.tag));
}
const selectedIn = (filter: Filter, byId: Map<string, Project>) => new Set(filter.ids.map(id => byId.get(id)?.link || id));

/**
 * The upstream whose commits are excluded from `primary`, if the relation is in effect (ADR 0007).
 * Only the direct upstream is read: commits it synced from further up are already among its own.
 */
function activeUpstream(all: Project[], byId: Map<string, Project>, primary: Project) {
  const declared = primary.upstream ? byId.get(primary.upstream) : undefined;
  const base = declared && (byId.get(declared.link) ?? declared);
  // On an upstream cycle shared commits would be excluded everywhere, so those relations are ignored.
  if (!base?.enabled || base.id === primary.id || upstreamCycle(all, primary.id, primary.upstream))
    return undefined;
  return base;
}

/**
 * What a statistic over `filter` reads: the logical projects in scope, the upstreams their synced
 * commits are matched against, and every repository of both. Undefined means all projects.
 */
export function statisticScope(store: Store, filter: Filter) {
  if (!filter.ids.length && !filter.group && !filter.tag)
    return undefined;
  const all = store.projects;
  const byId = new Map(all.map(p => [p.id, p]));
  const selected = selectedIn(filter, byId);
  const projects = new Set<string>();
  for (const p of all) {
    if (inScope(p, byId.get(names(p)) || p, filter, selected))
      projects.add(names(p));
  }
  const upstreams = new Set<string>();
  for (const id of projects) {
    const primary = byId.get(id);
    const base = primary && activeUpstream(all, byId, primary);
    if (base && !projects.has(base.id))
      upstreams.add(base.id);
  }
  const repositories = all.filter(p => projects.has(names(p)) || upstreams.has(names(p))).map(p => p.id);
  return { projects: [...projects], upstreams: [...upstreams], repositories };
}

/**
 * Pairs of logical projects in scope whose indexed commits in range share hashes. Copies of one
 * logical project are merged first, so only unrelated projects are reported.
 */
export function sharedHistory(store: Store, filter: Filter) {
  const all = store.projects;
  const byId = new Map(all.map(p => [p.id, p]));
  const selected = selectedIn(filter, byId);
  const owner = new Map<string, string>();
  for (const p of all) {
    const primary = byId.get(names(p)) || p;
    if (p.signature && inScope(p, primary, filter, selected))
      owner.set(p.id, names(p));
  }
  if (new Set(owner.values()).size < 2)
    return [];
  const [from, until] = bounds(filter.from, filter.to, store.config.zone);
  const repos = [...owner.keys()];
  // Cherry-picked commits differ in hash but keep their patch id.
  const query = store.db.prepare(`select group_concat(repo, char(10)) from commits
    where active=1 and ts>=? and ts<? and repo in (${repos.map(() => '?').join(',')})
    group by case when patch <> '' then patch else hash end having count(*) > 1`);
  query.setReturnArrays(true);
  const pairs = new Map<string, { a: string, b: string, count: number }>();
  for (const [list] of query.iterate(from, until, ...repos) as Iterable<unknown[]>) {
    const ids = [...new Set(String(list).split('\n').map(repo => owner.get(repo)!))].sort();
    for (const [i, a] of ids.entries()) {
      for (const b of ids.slice(i + 1)) {
        const key = pairKey(a, b);
        const entry = pairs.get(key) ?? { a, b, count: 0 };
        pairs.set(key, entry);
        entry.count++;
      }
    }
  }
  return [...pairs.values()];
}

/**
 * Hashes and patch ids of the enabled repositories of one logical project in `[from, until)`.
 * Merged or rebased commits keep their hash elsewhere; cherry-picked ones keep only their patch id.
 */
function projectHistory(store: Store, all: Project[], main: string, from: number, until: number, except = '') {
  const read = store.db.prepare('select hash, patch from commits where repo=? and active=1 and ts>=? and ts<?');
  read.setReturnArrays(true);
  const hashes = new Set<string>();
  const patches = new Set<string>();
  for (const repo of all) {
    if (repo.enabled && repo.id !== except && names(repo) === main) {
      for (const [hash, patch] of read.iterate(repo.id, from, until) as Iterable<unknown[]>) {
        hashes.add(String(hash));
        if (patch)
          patches.add(String(patch));
      }
    }
  }
  return (hash: string, patch: string) => hashes.has(hash) || (!!patch && patches.has(patch));
}

/**
 * Non-merge commits of `id` that `main` (with its copies) has under neither the same hash nor the
 * same patch id, compared only over the time both have indexed. Undefined when either side is not indexed.
 */
export function ownCommits(store: Store, id: string, main: string) {
  const all = store.projects;
  const project = all.find(p => p.id === id);
  const group = all.filter(p => p.enabled && p.id !== id && names(p) === main);
  if (!project?.signature || project.error || !group.length || group.some(p => !p.signature || p.error))
    return undefined;
  const from = Math.max(project.start, ...group.map(p => p.start));
  const known = projectHistory(store, all, main, from, Number.MAX_SAFE_INTEGER, id);
  const read = store.db.prepare('select hash, patch from commits where repo=? and active=1 and mer=0 and ts>=?');
  read.setReturnArrays(true);
  let total = 0;
  let own = 0;
  for (const [hash, patch] of read.iterate(id, from) as Iterable<unknown[]>) {
    total++;
    if (!known(String(hash), patch ? String(patch) : ''))
      own++;
  }
  return { own, total };
}

export function stats(store: Store, filter: Filter, summary = false, cutoffTime?: string): Stats {
  validateCutoff(cutoffTime);
  if (!summary || store.db.isTransaction)
    return calculate(store, filter, { summary, cutoffTime });
  // Summary results contain no source text or individual commits. A replacement
  // DB has a new key; any write to this connection invalidates the result.
  const key = JSON.stringify([
    filter,
    cutoffTime,
    store.changeToken,
  ]);
  let cache = summaries.get(store.db);
  if (!cache) {
    cache = new Map();
    summaries.set(store.db, cache);
  }
  const found = cache.get(key);
  if (found)
    return structuredClone(found);
  const result = calculate(store, filter, { summary: true, cutoffTime });
  if (cache.size >= 16)
    cache.delete(cache.keys().next().value!);
  cache.set(key, structuredClone(result));
  return result;
}
function dateBuckets(zone: string) {
  return bucketFormatter(new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }));
}

function prepare(store: Store, filter: Filter) {
  const config = store.config;
  const all = store.projects;
  const [from, until] = bounds(filter.from, filter.to, config.zone);
  const dateFor = dateBuckets(config.zone);
  const ignores = new Map<string, ReturnType<typeof matcher>>();
  const byId = new Map(all.map(p => [p.id, p]));
  const bots = matcher(config.bots);
  const people = new Map<string, Stats['people'][number]>();
  for (const [email, author] of authors(store)) {
    const alias = Object.hasOwn(config.aliases, email) ? config.aliases[email] : undefined;
    people.set(email, {
      author,
      email,
      name: alias?.name || author || email,
      team: alias?.team || '',
      bot: alias?.bot ?? (bots(email) || bots(author)),
    });
  }
  // Equal Git names are not evidence that two email addresses belong to
  // the same person. Only explicit aliases should join those identities.
  const counts = new Map<string, number>();
  for (const person of people.values()) counts.set(person.name, (counts.get(person.name) || 0) + 1);
  for (const person of people.values()) {
    if ((counts.get(person.name) || 0) > 1 && !Object.hasOwn(config.aliases, person.email)) {
      person.name += ` <${person.email}>`;
    }
  }
  return { config, all, from, until, dateFor, ignores, byId, people };
}

interface Scan {
  summary: boolean
  cutoffTime?: string
  visit?: Visitor
  selection?: Map<string, string[]>
  context?: ReturnType<typeof prepare>
}

// Share the author directory, calendar and ignore rules across all parts
// of one read snapshot. No references survive the query.
export function repositoryReader(store: Store, filter: Filter) {
  const context = prepare(store, filter);
  return {
    config: context.config,
    projects: context.all,
    read: (repo: string, visit?: Visitor) =>
      calculate(store, { ...filter, ids: [repo] }, { summary: !visit, visit, context }),
    // Empty selection returns current coverage and people without scanning commits.
    select: (selection: Map<string, string[]>) =>
      calculate(store, filter, { summary: false, selection, context }),
  };
}

function calculate(store: Store, filter: Filter, options: Scan): Stats {
  const { summary, cutoffTime, visit, selection } = options;
  const { config, all, from, until, dateFor, ignores, byId, people } = options.context ?? prepare(store, filter);
  // Compare wall time on the last day only, including a repeated hour on DST fallback.
  const lastDay = cutoffTime ? bounds(filter.to, filter.to, config.zone)[0] : until;
  const clock = cutoffTime
    ? new Intl.DateTimeFormat('en-GB', {
        timeZone: config.zone,
        hourCycle: 'h23',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : undefined;
  if (!Number.isFinite(from) || !Number.isFinite(until) || from >= until)
    throw new Error('起止日期无效');
  const rows: Row[] = [];
  const coverageIssues: NonNullable<Stats['coverageIssues']> = [];
  const projects: Stats['projects'] = {};
  const daily: Stats['daily'] = {};
  const metrics = zero();
  const seen = new Set<string>();
  const linked = new Set<string>();
  const patches = new Map<string, string>();
  const kept = new Set(config.keep);
  const paths = new Set<string>();
  const selected = selectedIn(filter, byId);
  const requested = resolvePeople(config, [...people.values()], filter.people);
  const ignored = new Set(config.ignored);
  const commitRules = config.rules.flatMap((rule, index) => rule.enabled ? [{ rule, index, test: compileRule(rule) }] : []);
  const smart = config.smart || Object.values(config.overrides).some(x => x.smart);
  const dailyMetrics: NonNullable<Stats['dailyMetrics']> = {};
  const activeDays = new Set<string>();
  // Matching synced commits by patch id needs the patch column even for summaries.
  const derived = all.some(p => p.enabled && p.upstream);
  const compact = summary && !smart && !commitRules.length && !derived;
  const columns = compact ? 'hash,ts,email,mer,files' : 'hash,ts,email,mer,files,author,subject,patch';
  const sql = `select ${columns} from commits where repo=? and active=1 and ts>=? and ts<?`;
  const sources: Iterable<Row>[] = [];
  const upstreams = new Map<string, ReturnType<typeof projectHistory>>();
  const warned = new Set<string>();
  // Use the primary copy as source if a commit is present in multiple worktrees.
  for (const p of all.sort((a, b) => Number(!!a.link) - Number(!!b.link))) {
    const pid = names(p);
    const primary = byId.get(pid) || p;
    if (!inScope(p, primary, filter, selected))
      continue;
    if (p.error || !p.signature) {
      const last = p.last ? `（上次成功 ${new Date(p.last).toLocaleString('zh-CN', { timeZone: config.zone })}）` : '';
      coverageIssues.push({
        projectId: p.id,
        projectName: p.name,
        kind: 'source',
        reason: (p.error || '尚未完成首次索引') + last,
      });
    }
    if (!p.signature)
      continue;
    if (p.start > from) {
      coverageIssues.push({
        projectId: p.id,
        projectName: p.name,
        kind: 'range',
        reason: `仅覆盖 ${day(p.start * 1000, config.zone)} 起的提交，请补充索引`,
      });
    }
    if (p.start >= until)
      continue;
    if (Object.hasOwn(projects, pid))
      linked.add(pid);
    projects[pid] ??= zero();
    sources.push(readRows(p, pid, primary.ignore));
  }
  // Only participating worktrees with overlapping ownership need primary precedence.
  const streaming = visit && !smart && !linked.size;
  if (!streaming) {
    for (const source of sources) {
      for (const row of source) {
        if (compact)
          accumulate(row);
        else rows.push(row);
      }
    }
  }
  // Commits a derived project synced from its upstream belong to the upstream, wherever it is in scope.
  function upstreamOf(primary: Project) {
    const base = activeUpstream(all, byId, primary);
    if (!base)
      return undefined;
    if ((!base.signature || base.start > from) && !warned.has(primary.id)) {
      warned.add(primary.id);
      coverageIssues.push({
        projectId: base.id,
        projectName: base.name,
        kind: base.signature ? 'range' : 'source',
        reason: `作为 ${primary.name} 的上游，索引不完整，同步到 ${primary.name} 的提交可能重复计入`,
      });
    }
    let synced = upstreams.get(base.id);
    if (!synced) {
      synced = projectHistory(store, all, base.id, from, until);
      upstreams.set(base.id, synced);
    }
    return { reason: `同步自上游 ${base.name}`, synced };
  }
  function* readRows(p: Project, pid: string, rules: string) {
    const custom = commitRules.filter(({ rule }) => !rule.projects.length || rule.projects.includes(pid));
    const flags = config.overrides[pid];
    const hashes = selection?.get(pid);
    if (selection && !hashes?.length)
      return;
    const upstream = upstreamOf(byId.get(pid) || p);
    const ignore = ignores.get(rules) ?? matcher(`${config.ignore}\n${rules}`);
    ignores.set(rules, ignore);
    const query = store.db.prepare(hashes
      ? `select ${columns} from json_each(?) as wanted cross join commits where repo=? and hash=wanted.value and active=1`
      : streaming ? `${sql} order by ts desc, hash desc` : sql);
    const changes = new Map<string, Change[]>();
    // Avoid materializing a keyed SQLite object for every commit. Node's
    // iterate type still describes object mode after setReturnArrays().
    query.setReturnArrays(true);
    const records = hashes ? query.iterate(JSON.stringify(hashes), p.id) : query.iterate(p.id, from, until);
    for (const record of records) {
      const [id, time, mail, mer, json, name, title, patch] = record as unknown as unknown[];
      if (
        clock
        && cutoffTime
        && Number(time) >= lastDay
        && clock.format(Number(time) * 1000) > cutoffTime
      ) {
        continue;
      }
      const hash = String(id);
      if (linked.has(pid)) {
        const key = `${pid}:${hash}`;
        if (seen.has(key))
          continue;
        seen.add(key);
      }
      const email = String(mail);
      const author = String(name);
      const who = people.get(email)!;
      if (
        !requested.has(email)
        || (filter.team && who.team !== filter.team)
      ) {
        continue;
      }
      const raw = String(json);
      let files = compact ? changes.get(raw) : undefined;
      if (!files) {
        files = (JSON.parse(raw) as Change[]).filter(f => !ignore(f.path));
        if (compact && changes.size < 2000 && raw.length < 2048)
          changes.set(raw, files);
      }
      const merge = !!mer;
      const ts = Number(time);
      const reasons: string[] = [];
      if (ignored.has(personId(config, email)))
        reasons.push('已忽略人员');
      if (who.bot && !(flags?.includeBots ?? config.includeBots))
        reasons.push('自动化提交');
      if (merge && !(flags?.merges ?? config.merges))
        reasons.push('合并提交');
      if (!files.length)
        reasons.push('无有效文件');
      if (upstream?.synced(hash, patch ? String(patch) : ''))
        reasons.push(upstream.reason);
      let matchedRules: number[] | undefined;
      for (const { rule, test, index } of custom) {
        if (test(String(title), author, email)) {
          reasons.push(`规则「${rule.name}」`);
          matchedRules ??= [];
          matchedRules.push(index);
        }
      }
      const reason = reasons.join(' · ');
      const date = dateFor(ts);
      let add = 0;
      let del = 0;
      for (const f of files) {
        add += f.add;
        del += f.del;
      }
      const row: Row = {
        pid,
        hash,
        ts,
        email,
        author,
        subject: String(title),
        merge,
        files,
        patch: String(patch),
        source: p.id,
        person: who.name,
        team: who.team,
        reason,
        matchedRules,
        date,
        add,
        del,
        duplicate: '',
      };
      yield row;
    }
  }
  if (streaming) {
    // A descending scan only tracks patch ancestry for the requested page.
    const retained: Row[] = [];
    for (const row of newestFirst(sources)) {
      accumulate(row);
      const keep = visit(row);
      if (row.patch && !row.reason) {
        const key = patchKey(row);
        if (keep || patches.has(key))
          patches.set(key, row.hash);
        if (keep)
          retained.push(row);
      }
    }
    for (const row of retained) {
      const oldest = patches.get(patchKey(row));
      if (oldest && oldest !== row.hash)
        row.duplicate = oldest;
    }
  }
  else {
    rows.sort(compareRows);
    for (const row of rows) accumulate(row);
    rows.reverse();
    if (visit) {
      for (const row of rows) visit(row);
      rows.length = 0;
    }
  }
  function accumulate(row: Row) {
    const m = projects[row.pid];
    m.raw++;
    metrics.raw++;
    if (!streaming && row.patch && (!summary || smart) && (!row.reason || smart)) {
      const key = patchKey(row);
      row.duplicate = patches.get(key) || '';
      if (!row.duplicate) {
        if (!row.reason)
          patches.set(key, row.hash);
      }
      else if ((config.overrides[row.pid]?.smart ?? config.smart) && !kept.has(row.hash)) {
        row.reason = [row.reason, `疑似重复 ${row.duplicate.slice(0, 10)}`].filter(Boolean).join(' · ');
      }
    }
    if (row.reason)
      return;
    if (!m.active) {
      metrics.active++;
      m.active = 1;
    }
    const dayMetrics = dailyMetrics[row.date] ??= { count: 0, add: 0, del: 0, active: 0 };
    dayMetrics.count++;
    dayMetrics.add += row.add;
    dayMetrics.del += row.del;
    const key = `${row.date}:${row.pid}`;
    if (!activeDays.has(key)) {
      activeDays.add(key);
      dayMetrics.active++;
    }
    daily[row.date] = (daily[row.date] || 0) + row.add + row.del;
    for (const f of row.files) {
      const key = `${row.pid}:${f.path}`;
      if (paths.has(key))
        continue;
      paths.add(key);
      m.files++;
      metrics.files++;
    }
    for (const metric of [m, metrics]) {
      metric.count++;
      metric.add += row.add;
      metric.del += row.del;
      metric.touches += row.files.length;
    }
  }
  return {
    metrics,
    rows: summary ? [] : rows,
    coverageIssues,
    warnings: coverageIssues.map(item => `${item.projectName}：${item.reason}`),
    status: !sources.length ? '不可用' : coverageIssues.length ? '部分完整' : '完整',
    dailyMetrics: Object.fromEntries(Object.entries(dailyMetrics).sort(([a], [b]) => a.localeCompare(b))),
    daily: streaming ? Object.fromEntries(Object.entries(daily).reverse()) : daily,
    projects,
    people: [...people.values()],
  };
}
