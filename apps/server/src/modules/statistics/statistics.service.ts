import type { Store } from '@gitpulse/database';
import type { Filter, Row, Stats } from '@gitpulse/shared';
import type { StatisticsQuery } from './statistics.schema';
import { sharedHistory, stats, visitStats } from '@gitpulse/git-engine';
import { classify, topFiles } from '@gitpulse/git-engine/dimensions';
import { rollup } from '@gitpulse/git-engine/rollup';
import { formatInTimeZone } from 'date-fns-tz';

type Result = Stats & { total: number, dimensions: Record<string, Record<string, number>> };

// Keep only the latest small page window per connection. Never persist commit data.
const recent = new WeakMap<Store['db'], { key: string, offset: number, result: Result }>();
const overlaps = new WeakMap<Store['db'], { key: string, result: ReturnType<typeof sharedHistory> }>();

// Grouping a large range by hash is slow; reuse it until the filter or any stored data changes.
export function querySharedHistory(store: Store, filter: Filter) {
  const key = JSON.stringify([filter, store.changeToken]);
  const cached = overlaps.get(store.db);
  if (cached?.key === key && !store.db.isTransaction)
    return cached.result;
  const result = sharedHistory(store, filter);
  if (!store.db.isTransaction)
    overlaps.set(store.db, { key, result });
  return result;
}

export function queryStatistics(store: Store, query: StatisticsQuery): Result {
  const { filter, summary, offset, limit, sameProgress } = query;
  const cutoff = sameProgress ? formatInTimeZone(Date.now(), store.config.zone, 'HH:mm:ss') : undefined;
  if (summary) {
    const totals = !sameProgress && rollup(store, filter);
    if (totals)
      return totals;
    return { ...stats(store, filter, true, cutoff), total: 0, dimensions: {} };
  }

  const db = store.db;
  if (sameProgress || limit > 100 || db.isTransaction)
    return page(store, query, limit, cutoff);
  const prior = store.changeToken;
  const cacheKey = (token: Store['changeToken']) => JSON.stringify([{ ...query, offset: 0 }, token]);
  const key = cacheKey(prior);
  const cached = recent.get(db);
  if (cached && cached.key === key && offset >= cached.offset) {
    const start = offset - cached.offset;
    if (start + limit <= cached.result.rows.length || cached.offset + cached.result.rows.length === cached.result.total)
      return structuredClone({ ...cached.result, rows: cached.result.rows.slice(start, start + limit) });
  }
  recent.delete(db);
  const result = (!query.search && !query.dimension && !query.sort && !query.excluded
    ? rollup(store, filter, { offset, capacity: limit * 2, validOnly: query.excluded === false })
    : undefined) ?? page(store, query, limit * 2);
  const after = store.changeToken;
  if (prior?.data_version === after?.data_version && result.rows.reduce((n, row) => n + row.files.length, 0) <= 8192 && JSON.stringify(result).length <= 512 * 1024)
    recent.set(db, { key: cacheKey(after), offset, result: structuredClone(result) });
  result.rows.length = Math.min(limit, result.rows.length);
  return result;
}

function page(store: Store, query: StatisticsQuery, capacity: number, cutoff?: string): Result {
  const { filter, offset, dimension, key } = query;
  const search = query.search.toLowerCase();
  const rows: Row[] = [];
  let total = 0;
  const dimensions: Result['dimensions'] = {};
  const classifyRow = classify(store.config.zone);
  let match = false;
  function add(k: string, s: string, n = 1) {
    if (k === dimension && s === key)
      match = true;
    const bins = (dimensions[k] ??= Object.create(null));
    bins[s] = (bins[s] || 0) + n;
  }
  const result = visitStats(store, filter, (row) => {
    match = !dimension;
    classifyRow(row, add);
    if (query.excluded !== undefined && !!row.reason !== query.excluded)
      return false;
    if ((query.sort === 'add' || query.sort === 'del') && !row[query.sort])
      return false;
    if (!match || (search && ![row.pid, row.hash, row.person, row.date, row.subject, row.reason, ...row.files.map(f => f.path)].some(s => s.toLowerCase().includes(search))))
      return false;
    total++;
    if (!query.sort && (total <= offset || rows.length >= capacity))
      return false;
    rows.push(row);
    return true;
  }, cutoff);
  if (query.sort) {
    const sort = query.sort;
    const value = (r: Row) => sort === 'total' ? r.add + r.del : r[sort];
    rows.sort((a, b) => value(b) - value(a));
    rows.splice(0, offset);
    rows.length = Math.min(rows.length, capacity);
  }
  topFiles(dimensions);
  return { ...result, rows, total, dimensions };
}
