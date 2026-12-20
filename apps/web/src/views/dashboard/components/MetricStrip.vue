<script setup lang="ts">
import type { Metrics } from '@gitpulse/shared';

import { computed } from 'vue';
import { useApp } from '@/client';
import { formatCount as fmt, formatLineCount } from '@/utils/formatCount';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';
import { peopleLabel } from './useFilterOptions';

const { analysis, prev, enabled, isFetching, known, stats, metrics, range, selected, compare, showDetail } = useStatistics();

const { state, filter } = useApp();
const recentSync = computed(() => state.projects
  .filter(p => p.enabled && p.last > 0 && Object.hasOwn(stats.value.projects, p.link || p.id))
  .sort((a, b) => b.last - a.last)
  .slice(0, 3));
const scopeDescription = computed(() => [
  `${filter.from} 至 ${filter.to}`,
  state.config.zone,
  peopleLabel(filter.people, state.config, stats.value.people),
  filter.team && `团队 ${filter.team}`,
  filter.ids.length ? filter.ids.map(id => state.projects.find(p => p.id === id)?.name ?? '失效项目').join('、') : '全部项目',
  filter.group && `分组 ${filter.group}`,
  filter.tag && `标签 ${filter.tag}`,
  `${Object.keys(stats.value.projects).length} 个可用项目`,
].filter(Boolean).join(' · '));
const comparisonHint = computed(() => {
  if (enabled.value && !isFetching.value && !known.value)
    return '当前统计不可用，暂不对比';
  if (stats.value.status === '部分完整' || prev.data.value?.status === '部分完整')
    return '统计范围不完整，暂不对比';
  if (prev.error.value || prev.data.value?.status === '不可用')
    return '对比数据不可用';
  return '';
});

const cards = [
  ['有效提交', 'count', ''],
  ['新增行数', 'add', '+'],
  ['删除行数', 'del', '−'],
  ['总变更行数', 'total', ''],
  ['活跃项目', 'active', ''],
] as const;
function value(m: Metrics, k: keyof Metrics | 'total') {
  return k === 'total' ? m.add + m.del : m[k];
}
function change(k: keyof Metrics | 'total') {
  const s = prev.data.value;
  if (!known.value || !s || comparisonHint.value || isFetching.value)
    return '—';
  const n = value(metrics.value, k);
  const old = value(s.metrics, k);
  return old === n
    ? '持平'
    : !old
        ? '新增'
        : `${(n > old ? '↑ ' : '↓ ') + Math.abs(((n - old) * 100) / old).toFixed(1)}%`;
}
</script>

<template>
  <section class="metrics">
    <button
      v-for="[label, k, prefix] in cards"
      :key="k"
      class="metric"
      :class="k"
      :title="`${range.join(' ~ ')} · ${change(k)}`"
      @click="showDetail({ title: `${label}明细`, sort: k === 'count' || k === 'active' ? undefined : k, active: k === 'active' })"
    >
      <span>{{ label }}</span><b>{{
        known ? formatLineCount(value(metrics, k), prefix) : '—'
      }}</b><small>{{ selected === '今日' && !compare ? '较昨日' : compare ? '较对比区间' : '较上期' }}
        <span>{{ change(k) }}</span></small>
    </button>
  </section>
  <div v-if="analysis" class="facts">
    <details>
      <summary>统计口径</summary><div class="rules">
        <small>{{ scopeDescription }}</small>
        <span>有效提交 {{ known ? fmt(metrics.count) : '—' }}</span>
        <span>原始提交 {{ known ? fmt(metrics.raw) : '—' }}</span>
        <span>净增行数 {{ known ? fmt(metrics.add - metrics.del) : '—' }}</span>
        <span>变更文件 {{ known ? fmt(metrics.files) : '—' }}</span>
        <span>累计文件变更 {{ known ? fmt(metrics.touches) : '—' }}</span>
        <button @click="showDetail({ title: '已排除提交', excluded: true })">
          已排除提交 {{ known ? fmt(metrics.raw - metrics.count) : '—' }}
        </button>
        <router-link to="/settings?tab=统计规则">查看统计规则</router-link>
        <small v-if="state.config.changes?.length || recentSync.length">以下变动可能影响统计结果</small>
        <small v-for="(entry, i) in state.config.changes?.slice(0, 5)" :key="i">{{ entry }}</small>
        <small v-for="p in recentSync" :key="p.id">{{ new Date(p.last).toLocaleString('zh-CN', { timeZone: state.config.zone }) }} · 最近同步 · {{ p.name }}</small>
      </div>
    </details>
    <span v-if="comparisonHint" role="status">{{ comparisonHint }}</span>
    <span v-else-if="range[0] && range[0] <= range[1]">对比 {{ range[0] }}<template v-if="range[0] !== range[1]"> 至 {{ range[1] }}</template></span>
  </div>
  <small v-else-if="comparisonHint" class="muted" role="status">{{ comparisonHint }}</small>
</template>

<style scoped>
.facts {
  display: flex;
  gap: 5px 16px;
  padding-inline: clamp(6px, 1.5cqw, 16px);
  flex-wrap: wrap;
  color: var(--sub);
  font-size: 12px;
  font-variant-numeric: tabular-nums;
}
summary {
  cursor: var(--cursor-interaction);
}
.rules {
  display: flex;
  gap: 6px 14px;
  flex-wrap: wrap;
  margin-top: 8px;
}
.rules button,
.rules a {
  font: inherit;
  color: var(--blue);
  background: none;
  padding: 0;
  border: 0;
}
.rules small {
  flex-basis: 100%;
  overflow-wrap: anywhere;
}
.facts > span {
  margin-left: auto;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  padding: 20px 0;
  border-block: var(--hairline) solid var(--color-border);
}
button.metric {
  display: block;
  text-align: left;
  padding: 0 0 0 clamp(12px, 2vw, 28px);
  background: none;
  border: 0;
  border-radius: 0;
  border-left: var(--hairline) solid var(--color-border);
  color: var(--sub);
  font-size: 12px;
  position: relative;
}
button.metric:first-child {
  border: 0;
  padding-left: 0;
}
.metric b {
  display: block;
  font: 500 clamp(17px, 2vw, 27px)/1.3 var(--font-mono);
  letter-spacing: -0.04em;
  color: var(--ink);
  margin-top: 6px;
  overflow-wrap: anywhere;
}
.add b {
  color: var(--green);
}
.del b {
  color: var(--red);
}
.metric small {
  position: absolute;
  top: 100%;
  opacity: 0;
  transition: opacity 0.17s;
  pointer-events: none;
  font-size: 11px;
}
.metric:is(:focus-visible, :hover) small {
  opacity: 1;
}
.metric:is(:focus-visible, :hover) > span {
  color: var(--blue);
}
@media (max-width: 720px) {
  .metrics {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 22px;
  }
  .metric:nth-child(odd) {
    border: 0;
    padding-left: 0;
  }
}
</style>
