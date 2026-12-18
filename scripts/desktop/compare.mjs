import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';

const mib = 1024 ** 2;
const stages = ['build', 'build:desktop', 'build:installer'];

export function median(values) {
  assert(values.length && values.every(n => Number.isFinite(n) && n > 0), '样本缺失或数值无效');
  const sorted = values.toSorted((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function compare(before, after) {
  const rows = [
    '| 指标 | 优化前 | 优化后 | 变化 |',
    '| --- | ---: | ---: | ---: |',
  ];
  function metric(label, source, key, scale = 1, digits = 1) {
    assert.equal(before[source].length, after[source].length, '前后样本数量不同');
    const [a, b] = [before, after].map(group => median(group[source].map((sample) => {
      if (key === 'total')
        return stages.reduce((sum, stage) => sum + sample[stage], 0);
      return sample[key];
    })));
    const delta = (b - a) / a * 100;
    const change = Math.abs(delta) < 0.005 ? '≈ 0%' : `${delta > 0 ? '+' : ''}${delta.toFixed(2)}%`;
    rows.push(`| ${label} | ${(a / scale).toFixed(digits)} | ${(b / scale).toFixed(digits)} | ${change} |`);
  }
  metric('工作台就绪（ms）', 'launch', 'ready');
  metric('工作集合计（MiB）', 'launch', 'workingSetKB', 1024);
  metric('首屏脚本（KiB）', 'launch', 'js', 1024);
  metric('首次打开命令面板（ms）', 'launch', 'command');
  metric('首次打开统计页（ms）', 'launch', 'analytics');
  metric('服务进程脚本（MiB）', 'build', 'worker', mib, 2);
  metric('应用归档（MiB）', 'build', 'asar', mib, 2);
  metric('解包目录（MiB）', 'build', 'unpacked', mib, 2);
  metric('安装包（MiB）', 'build', 'installer', mib, 2);
  for (const key of [...stages, 'total'])
    metric(`${key === 'total' ? '全流程' : key}（秒）`, 'build', key, 1000, 2);
  return rows.join('\n');
}

async function samples(dir) {
  const load = async name => JSON.parse(await readFile(join(dir, `${name}.json`), 'utf8'));
  return { build: await load('build'), launch: await load('launch') };
}

if (import.meta.main) {
  const [before, after] = process.argv.slice(2);
  assert(before && after, '请传入优化前和优化后的样本目录');
  console.log(compare(await samples(before), await samples(after)));
}
