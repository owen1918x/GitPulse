import type { Store } from '@gitpulse/database';
import type { Change, Filter, Project, Row, Stats } from '@gitpulse/shared';
import { bounds, day, names, zero } from '@gitpulse/shared';
import { Minimatch } from 'minimatch';
import { compareRows, newestFirst } from './merge-rows';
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
  const next = store.db.prepare(
    'select email,author from commits where active=1 and email>? order by email,author limit 1',
  );
  let row = store.db
    .prepare('select email,author from commits where active=1 order by email,author limit 1')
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
  const warnings: string[] = [];
  const projects: Stats['projects'] = {};
  const daily: Stats['daily'] = {};
  const metrics = zero();
  const seen = new Set<string>();
  const linked = new Set<string>();
  const patches = new Map<string, string>();
  const kept = new Set(config.keep);
  const paths = new Set<string>();
  const selected = new Set(filter.ids.map(id => byId.get(id)?.link || id));
  const requested = new Set(filter.people);
  const compact = summary && !config.smart;
  const columns = compact ? 'hash,ts,email,mer,files' : 'hash,ts,email,mer,files,author,subject,patch';
  const sql = `select ${columns} from commits where repo=? and active=1 and ts>=? and ts<?`;
  const sources: Iterable<Row>[] = [];
  // Use the primary copy as source if a commit is present in multiple worktrees.
  for (const p of all.sort((a, b) => Number(!!a.link) - Number(!!b.link))) {
    const pid = names(p);
    const primary = byId.get(pid) || p;
    if (
      !p.enabled
      || !primary.enabled
      || (selected.size && !selected.has(pid))
      || (filter.group && primary.group !== filter.group)
      || (filter.tag && !primary.tags.split(/[,，\s]+/).includes(filter.tag))
    ) {
      continue;
    }
    if (p.error || !p.signature) {
      warnings.push(
        `${p.name
        }：${
          p.error || '尚未完成首次索引'
        }${p.last
          ? `（上次成功 ${new Date(p.last).toLocaleString('zh-CN', { timeZone: config.zone })}）`
          : ''}`,
      );
    }
    if (!p.signature)
      continue;
    if (p.start > from)
      warnings.push(`${p.name}：仅覆盖 ${day(p.start * 1000, config.zone)} 起的提交，请补充索引`);
    if (p.start >= until)
      continue;
    if (Object.hasOwn(projects, pid))
      linked.add(pid);
    projects[pid] ??= zero();
    sources.push(readRows(p, pid, primary.ignore));
  }
  // Only participating worktrees with overlapping ownership need primary precedence.
  const streaming = visit && !config.smart && !linked.size;
  if (!streaming) {
    for (const source of sources) {
      for (const row of source) {
        if (compact)
          accumulate(row);
        else rows.push(row);
      }
    }
  }
  function* readRows(p: Project, pid: string, rules: string) {
    const hashes = selection?.get(pid);
    if (selection && !hashes?.length)
      return;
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
        (requested.size && !requested.has(who.name) && !requested.has(email))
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
      const reason
        = who.bot && !requested.size
          ? '自动化提交'
          : merge && !config.merges
            ? '合并提交'
            : !files.length
                ? '无有效文件'
                : '';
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
    if (row.reason)
      return;
    if (!streaming && row.patch && (!summary || config.smart)) {
      const key = patchKey(row);
      row.duplicate = patches.get(key) || '';
      if (!row.duplicate) {
        patches.set(key, row.hash);
      }
      else if (config.smart && !kept.has(row.hash)) {
        row.reason = `疑似重复 ${row.duplicate.slice(0, 10)}`;
        return;
      }
    }
    if (!m.active) {
      metrics.active++;
      m.active = 1;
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
    warnings,
    status: !sources.length ? '不可用' : warnings.length ? '部分完整' : '完整',
    daily: streaming ? Object.fromEntries(Object.entries(daily).reverse()) : daily,
    projects,
    people: [...people.values()],
  };
}
