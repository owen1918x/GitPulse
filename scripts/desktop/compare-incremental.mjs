import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import process from 'node:process';
import { median } from './compare.mjs';

const operations = {
  first: '首次全年明细',
  summary: '随后的全年汇总',
  third: '第三页',
  reopened: '重开数据库后全年明细',
  updated: '单仓增量后全年明细',
  updatedSummary: '增量后全年汇总',
};

export function compareIncremental(before, after) {
  assert(before.length && before.length === after.length, '样本数不同或为空');
  const date = before[0].date;
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(date).toISOString().slice(0, 10), date);
  const lines = ['| 指标 | 优化前 | 优化后 | 变化 |', '| --- | ---: | ---: | ---: |'];
  function metric(label, read, scale = 1) {
    const [a, b] = [before, after].map(samples => median(samples.map(read)) / scale);
    lines.push(`| ${label} | ${a.toFixed(1)} | ${b.toFixed(1)} | ${((b / a - 1) * 100).toFixed(1)}% |`);
  }
  for (const [key, label] of Object.entries(operations)) {
    for (const sample of [...before, ...after]) {
      assert.equal(sample.date, date);
      assert.match(sample[key].digest, /^[a-f0-9]{64}$/);
      assert.equal(sample[key].digest, before[0][key].digest, `${label}响应有差异`);
    }
    metric(`${label}（ms）`, sample => sample[key].ms);
  }
  metric('上述六次查询合计（ms）', sample => Object.keys(operations).reduce((n, key) => n + sample[key].ms, 0));
  metric('写入并激活（ms）', sample => sample.writeMs);
  metric('前三次查询后库大小（MiB）', sample => sample.sizeBuilt, 1024 ** 2);
  return lines.join('\n');
}

if (import.meta.main) {
  const load = async path => JSON.parse(await readFile(path, 'utf8'));
  console.log(compareIncremental(await load(process.argv[2]), await load(process.argv[3])));
}
