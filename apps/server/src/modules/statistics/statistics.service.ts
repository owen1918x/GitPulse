import type { Store } from '@gitpulse/database';
import type { StatisticsQuery } from './statistics.schema';
import { stats } from '@gitpulse/git-engine';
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
export function queryStatistics(store: Store, query: StatisticsQuery) {
  const { filter, summary, offset, limit, search, dimension, key, sameProgress } = query;
  const result = stats(
    store,
    filter,
    summary,
    sameProgress ? formatInTimeZone(Date.now(), store.config.zone, 'HH:mm:ss') : undefined,
  );
  let rows = search
    ? result.rows.filter(r =>
        [r.pid, r.hash, r.person, r.date, r.subject, r.reason, ...r.files.map(f => f.path)].some(
          s => s.toLowerCase().includes(search.toLowerCase()),
        ),
      )
    : result.rows;
  const dimensions: Record<string, Record<string, number>> = {};
  let match = false;
  const matched = new Set<string>();
  function add(k: string, s: string, n = 1) {
    if (k === dimension && s === key)
      match = true;
    const bins = (dimensions[k] ??= Object.create(null));
    bins[s] = (bins[s] || 0) + n;
  }
  const zone = store.config.zone;
  const hours = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' });
  if (!summary) {
    for (const row of result.rows) {
      if (row.reason)
        continue;
      match = false;
      add('人员贡献', row.person, row.add + row.del);
      add(`project:${row.pid}`, row.date, row.add + row.del);
      add('提交类型', row.subject.match(/^(\w+)(?:\(.+?\))?!?[:：]/)?.[1] || '其他');
      add('星期分布', '日一二三四五六'[new Date(row.date).getUTCDay()]);
      add('提交时段', `${hours.format(row.ts * 1000)}时`);
      add('新增行数', row.date, row.add);
      add('删除行数', row.date, row.del);
      for (const f of row.files) {
        const ext
          = f.path
            .split('/')
            .pop()
            ?.match(/\.([^.]+)$/)?.[1]
            .toLowerCase() || '无扩展名';
        add('文件类型', ext);
        add('编程语言', Object.hasOwn(lang, ext) ? lang[ext] : '其他', f.add + f.del);
        add('高频文件', f.path);
      }
      if (match)
        matched.add(row.pid + row.hash);
    }
  }
  if (dimension)
    rows = rows.filter(r => matched.has(r.pid + r.hash));
  if (dimensions['高频文件']) {
    dimensions['高频文件'] = Object.fromEntries(
      Object.entries(dimensions['高频文件'])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20),
    );
  }
  return {
    ...result,
    rows: summary ? [] : rows.slice(offset, offset + limit),
    total: rows.length,
    dimensions,
  };
}
