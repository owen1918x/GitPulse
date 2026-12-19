import type { Store } from '@gitpulse/database';
import type { Filter, Metrics, Row, Stats } from '@gitpulse/shared';
import type { Dimensions } from './dimensions';
import { createHash } from 'node:crypto';
import { classify, topFiles } from './dimensions';
import { newestFirst } from './merge-rows';
import { repositoryReader } from './stats';

type Reader = ReturnType<typeof repositoryReader>;
interface Window {
  validOnly?: boolean
  offset: number
  capacity: number
}

interface Summary {
  metrics: Metrics
  dailyMetrics: Stats['dailyMetrics']
  daily: Stats['daily']
}
interface Event {
  ts: number
  hash: string
  bins: [string, string, number][]
}
type Reference = Pick<Row, 'pid' | 'hash' | 'ts' | 'duplicate'>;
interface Detail {
  events: Event[]
  prefix: Reference[]
}
interface Part extends Summary {
  detail?: Detail
}
const prefixSize = 200;
// Refuse oversized or unusually high-cardinality workspaces before retaining
// another copy of every distinct file in the statistics engine.
const oversized = new WeakMap<Store['db'], string>();
const tooLarge = Symbol('rollup limit');
const maxPart = 1024 * 1024;

// Record each bin once at its most recent occurrence. Replaying these events
// across repositories preserves first-seen ordering, including tied top files.
function build({ read }: Reader, repo: string, validOnly?: boolean, classifyRow?: ReturnType<typeof classify>): Part {
  if (!classifyRow) {
    const { metrics, daily, dailyMetrics } = read(repo);
    return { metrics, daily, dailyMetrics };
  }
  const seen = new Map<string, Map<string, Event['bins'][number]>>();
  const events: Event[] = [];
  const retained: Row[] = [];
  let current: Row;
  let keyUnits = 0;
  function add(kind: string, key: string, amount = 1) {
    let bins = seen.get(kind);
    if (!bins) {
      bins = new Map();
      seen.set(kind, bins);
    }
    const found = bins.get(key);
    if (found) {
      found[2] += amount;
      return;
    }
    keyUnits += kind.length + key.length + 32;
    if (keyUnits > maxPart)
      throw tooLarge;
    const { ts, hash } = current;
    let event = events.at(-1);
    if (!event || event.hash !== hash) {
      event = { ts, hash, bins: [] };
      events.push(event);
    }
    const bin: Event['bins'][number] = [kind, key, amount];
    bins.set(key, bin);
    event.bins.push(bin);
  }
  const { metrics, daily, dailyMetrics } = read(repo, (row) => {
    current = row;
    classifyRow(row, add);
    if (validOnly && row.reason)
      return false;
    if (retained.length >= prefixSize)
      return false;
    retained.push(row);
    return true;
  });
  const prefix = retained.map(({ pid, hash, ts, duplicate }) => ({ pid, hash, ts, duplicate }));
  return { metrics, daily, dailyMetrics, detail: { events, prefix } };
}

function combine(reader: Reader, result: Stats, details: Detail[], { offset, capacity, validOnly }: Window) {
  const dimensions: Dimensions = {};
  for (const event of newestFirst(details.map(d => d.events))) {
    for (const [kind, key, count] of event.bins) {
      const bins = (dimensions[kind] ??= Object.create(null));
      bins[key] = (bins[key] || 0) + count;
    }
  }
  topFiles(dimensions);
  const selected = new Map<string, string[]>();
  const duplicates = new Map<string, string>();
  let position = 0;
  for (const row of newestFirst(details.map(d => d.prefix))) {
    if (position++ < offset)
      continue;
    if (position > offset + capacity)
      break;
    const hashes = selected.get(row.pid) ?? [];
    hashes.push(row.hash);
    selected.set(row.pid, hashes);
    duplicates.set(`${row.pid}:${row.hash}`, row.duplicate);
  }
  const { rows } = reader.select(selected);
  for (const row of rows)
    row.duplicate = duplicates.get(`${row.pid}:${row.hash}`) ?? '';
  result.daily = Object.fromEntries(Object.entries(result.daily).sort(([a], [b]) => a.localeCompare(b)));
  return { ...result, rows, total: validOnly ? result.metrics.count : result.metrics.raw, dimensions };
}

interface Write {
  repo: string
  signature: string
  totals: string
  detail: string | null
}

function collect(store: Store, filter: Filter, page: Window | undefined, writes: Write[]) {
  const summary = !page;
  const reader = repositoryReader(store, filter);
  const { config, projects: all } = reader;
  if (config.smart || Object.values(config.overrides).some(x => x.smart) || all.some(p => p.enabled && (p.link || p.upstream)))
    return;
  const result = reader.select(new Map());
  const context = JSON.stringify([2, !!page?.validOnly, config.overrides, config.rules, config.ignored, config.includeBots, config.aliases, config.following, config.collections, filter.from, filter.to, filter.people, filter.team, config.zone, config.ignore, config.merges, result.people]);
  const details: Detail[] = [];
  const classifyRow = summary ? undefined : classify(config.zone);
  const read = store.db.prepare(`select summary, ${summary ? 'null' : 'detail'} as payload from stat_rollups
    where repo=? and signature=? and (kind='detail' or kind=?) order by kind limit 1`);
  let units = 0;
  for (const project of all) {
    const repo = project.id;
    if (!Object.hasOwn(result.projects, repo))
      continue;
    const signature = createHash('sha256').update(context).update(project.ignore).digest('hex');
    const cached = read.get(repo, signature, summary ? 'summary' : 'detail');
    let part: Part;
    if (cached) {
      part = JSON.parse(String(cached.summary));
      if (!summary)
        part.detail = JSON.parse(String(cached.payload));
      units += String(cached.summary).length + String(cached.payload).length;
    }
    else {
      part = build(reader, repo, page?.validOnly, classifyRow);
      const totals = JSON.stringify({ metrics: part.metrics, daily: part.daily, dailyMetrics: part.dailyMetrics });
      const detail = part.detail ? JSON.stringify(part.detail) : null;
      const size = totals.length + (detail?.length ?? 0);
      units += size;
      if (size <= maxPart)
        writes.push({ repo, signature, totals, detail });
    }
    if (units > 16 * maxPart)
      throw tooLarge;
    result.projects[repo] = part.metrics;
    for (const key of Object.keys(result.metrics) as (keyof Metrics)[])
      result.metrics[key] += part.metrics[key];
    for (const [date, value] of Object.entries(part.daily))
      result.daily[date] = (result.daily[date] || 0) + value;
    for (const [date, m] of Object.entries(part.dailyMetrics ?? {})) {
      const sum = result.dailyMetrics![date] ??= { count: 0, add: 0, del: 0, active: 0 };
      sum.count += m.count;
      sum.add += m.add;
      sum.del += m.del;
      sum.active += m.active;
    }
    if (part.detail)
      details.push(part.detail);
  }
  result.dailyMetrics = Object.fromEntries(Object.entries(result.dailyMetrics!).sort(([a], [b]) => a.localeCompare(b)));
  if (summary)
    return { ...result, total: 0, dimensions: {} };
  return combine(reader, result, details, page);
}

export function rollup(store: Store, filter: Filter, page?: Window) {
  const db = store.db;
  if (db.isTransaction || (page && page.offset + page.capacity > prefixSize)
    || Date.parse(filter.to) - Date.parse(filter.from) < 27 * 86400000) {
    return;
  }
  const writes: Write[] = [];
  const token = store.changeToken;
  const key = createHash('sha256').update(JSON.stringify([token, filter, !!page])).digest('hex');
  if (oversized.get(db) === key)
    return;
  const version = token?.data_version;
  db.exec('begin');
  let result;
  try {
    result = collect(store, filter, page, writes);
  }
  catch (error) {
    if (error === tooLarge) {
      oversized.set(db, key);
      return;
    }
    throw error;
  }
  finally {
    db.exec('rollback');
  }
  if (result && writes.length) {
    try {
      store.transaction(() => {
        if (version !== store.changeToken?.data_version)
          return;
        const put = db.prepare('insert or replace into stat_rollups(repo,kind,signature,summary,detail) values(?,?,?,?,?)');
        for (const row of writes)
          put.run(row.repo, page ? 'detail' : 'summary', row.signature, row.totals, row.detail);
      });
    }
    catch (error) {
      // A busy, read-only or full database must not turn a successful read into a failure.
      if (!(error instanceof Error && 'errcode' in error && [5, 6, 8, 13].includes(Number(error.errcode) & 255)))
        throw error;
    }
  }
  return result;
}
