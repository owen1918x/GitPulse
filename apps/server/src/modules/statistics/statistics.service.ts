import type { Store } from '@gitpulse/database';
import type { Row, Stats } from '@gitpulse/shared';
import type { StatisticsQuery } from './statistics.schema';
import { stats, visitStats } from '@gitpulse/git-engine';
import { bucketFormatter } from '@gitpulse/git-engine/time-bucket';
import { formatInTimeZone } from 'date-fns-tz';

const lang: Record<string, string> = {
  js: 'JavaScript',
  ts: 'TypeScript',
  jsx: 'JavaScript',
  tsx: 'TypeScript',
  py: 'Python',
  java: 'Java',
  cs: 'C#',
  go: 'Go',
  vue: 'Vue',
  html: 'HTML',
  css: 'CSS',
  rs: 'Rust',
  cpp: 'C++',
  c: 'C',
  swift: 'Swift',
  kt: 'Kotlin',
  php: 'PHP',
  rb: 'Ruby',
};
type Result = Stats & { total: number, dimensions: Record<string, Record<string, number>> };

// Keep only the latest small page window per connection. Never persist commit data.
const recent = new WeakMap<Store['db'], { key: string, offset: number, result: Result }>();

export function queryStatistics(store: Store, query: StatisticsQuery): Result {
  const { filter, summary, offset, limit, sameProgress } = query;
  const cutoff = sameProgress ? formatInTimeZone(Date.now(), store.config.zone, 'HH:mm:ss') : undefined;
  if (summary)
    return { ...stats(store, filter, true, cutoff), total: 0, dimensions: {} };

  const db = store.db;
  if (sameProgress || limit > 100 || db.isTransaction)
    return page(store, query, limit, cutoff);
  const key = JSON.stringify([{ ...query, offset: 0 }, store.changeToken]);
  const cached = recent.get(db);
  if (cached && cached.key === key && offset >= cached.offset) {
    const start = offset - cached.offset;
    if (start + limit <= cached.result.rows.length || cached.offset + cached.result.rows.length === cached.result.total)
      return structuredClone({ ...cached.result, rows: cached.result.rows.slice(start, start + limit) });
  }
  recent.delete(db);
  const result = page(store, query, limit * 2);
  if (result.rows.reduce((n, row) => n + row.files.length, 0) <= 8192 && JSON.stringify(result).length <= 512 * 1024)
    recent.set(db, { key, offset, result: structuredClone(result) });
  result.rows.length = Math.min(limit, result.rows.length);
  return result;
}

function page(store: Store, query: StatisticsQuery, capacity: number, cutoff?: string): Result {
  const { filter, offset, dimension, key } = query;
  const search = query.search.toLowerCase();
  const rows: Row[] = [];
  let total = 0;
  const dimensions: Result['dimensions'] = {};
  const extensions = new Map<string, string>();
  let lastDate = '';
  let weekday = '';
  let match = false;
  function add(k: string, s: string, n = 1) {
    if (k === dimension && s === key)
      match = true;
    const bins = (dimensions[k] ??= Object.create(null));
    bins[s] = (bins[s] || 0) + n;
  }
  const hour = bucketFormatter(new Intl.DateTimeFormat('en-GB', { timeZone: store.config.zone, hour: '2-digit', hourCycle: 'h23' }));
  const result = visitStats(store, filter, (row) => {
    match = !dimension;
    if (!row.reason) {
      add('人员贡献', row.person, row.add + row.del);
      add(`project:${row.pid}`, row.date, row.add + row.del);
      add('提交类型', row.subject.match(/^(\w+)(?:\(.+?\))?!?[:：]/)?.[1] || '其他');
      if (lastDate !== row.date) {
        lastDate = row.date;
        weekday = '日一二三四五六'[new Date(row.date).getUTCDay()];
      }
      add('星期分布', weekday);
      add('提交时段', `${hour(row.ts)}时`);
      add('新增行数', row.date, row.add);
      add('删除行数', row.date, row.del);
      for (const f of row.files) {
        let ext = extensions.get(f.path);
        if (!ext) {
          ext = f.path.match(/\.([^./]+)$/)?.[1].toLowerCase() || '无扩展名';
          if (extensions.size < 8192)
            extensions.set(f.path, ext);
        }
        add('文件类型', ext);
        add('编程语言', Object.hasOwn(lang, ext) ? lang[ext] : '其他', f.add + f.del);
        add('高频文件', f.path);
      }
    }
    if (!match || (search && ![row.pid, row.hash, row.person, row.date, row.subject, row.reason, ...row.files.map(f => f.path)].some(s => s.toLowerCase().includes(search))))
      return false;
    total++;
    if (total <= offset || rows.length >= capacity)
      return false;
    rows.push(row);
    return true;
  }, cutoff);
  if (dimensions['高频文件']) {
    dimensions['高频文件'] = Object.fromEntries(
      Object.entries(dimensions['高频文件'])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20),
    );
  }
  return { ...result, rows, total, dimensions };
}
