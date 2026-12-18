import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { median } from './compare.mjs';
import { cycles, queries } from './large-scenario.mjs';

export function compareLarge(before, after) {
  assert(before.length > 0 && before.length === after.length, '样本数量不同或为空');
  const reference = before[0];
  assert.match(reference.date, /^\d{4}-\d{2}-\d{2}$/, '统计日期无效');
  const instant = Date.parse(reference.date);
  assert(Number.isFinite(instant) && new Date(instant).toISOString().slice(0, 10) === reference.date, '统计日期无效');
  for (const sample of [...before, ...after]) {
    assert(sample.date && sample.date === reference.date, '统计日期不同');
    assert.equal(sample.switches.length, cycles);
    assert.equal(sample.queries.length, queries.length);
    sample.queries.forEach(({ digest }, i) => {
      assert.match(digest, /^[a-f0-9]{64}$/);
      assert.equal(digest, reference.queries[i].digest, '统计结果不一致');
    });
  }

  const rows = ['| 指标 | 优化前 | 优化后 | 变化 |', '| --- | ---: | ---: | ---: |'];
  function metric(name, read, scale = 1) {
    const [a, b] = [before, after].map(samples => median(samples.map(read)) / scale);
    rows.push(`| ${name} | ${a.toFixed(1)} | ${b.toFixed(1)} | ${((b / a - 1) * 100).toFixed(1)}% |`);
  }
  metric('工作台就绪（ms）', s => s.home);
  metric('首次打开统计页（ms）', s => s.switches[0].analysis);
  metric('再次打开统计页（ms）', s => median(s.switches.slice(1).map(x => x.analysis)));
  metric('返回工作台（ms）', s => median(s.switches.map(x => x.back)));
  queries.forEach(({ label }, i) => metric(`${label}（ms）`, s => s.queries[i].ms));
  metric('三次查询耗时之和（ms）', s => s.queries.reduce((sum, q) => sum + q.ms, 0));
  metric('工作台初始工作集（MiB）', s => s.initial.total, 1024);
  metric('第六轮切页后渲染进程（MiB）', s => s.switches.at(-1).renderer, 1024);
  metric('全年查询工作集峰值（MiB）', s => s.peak.total, 1024);
  metric('峰值时 Utility 进程合计（MiB）', s => s.peak.utility, 1024);
  metric('查询结束两秒后工作集（MiB）', s => s.after.total, 1024);
  return rows.join('\n');
}

if (import.meta.main) {
  const load = async dir => JSON.parse(await readFile(join(dir, 'large.json'), 'utf8'));
  console.log(compareLarge(await load(process.argv[2]), await load(process.argv[3])));
}
