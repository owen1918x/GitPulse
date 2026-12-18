import type { Row } from '@gitpulse/shared';
import { bucketFormatter } from './time-bucket';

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

export type Dimensions = Record<string, Record<string, number>>;

export function topFiles(dimensions: Dimensions) {
  if (dimensions['高频文件']) {
    dimensions['高频文件'] = Object.fromEntries(
      Object.entries(dimensions['高频文件'])
        .sort((a, b) => b[1] - a[1])
        .slice(0, 20),
    );
  }
}

export function classify(zone: string) {
  const hour = bucketFormatter(new Intl.DateTimeFormat('en-GB', { timeZone: zone, hour: '2-digit', hourCycle: 'h23' }));
  const extensions = new Map<string, string>();
  let lastDate = '';
  let weekday = '';
  return (row: Row, add: (kind: string, key: string, amount?: number) => void) => {
    if (row.reason)
      return;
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
  };
}
