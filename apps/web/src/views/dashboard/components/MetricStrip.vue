<script setup lang="ts">
import type { Metrics } from '@gitpulse/shared';

import { formatCount as fmt } from '@/utils/formatCount';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';

const { analysis, prev, known, metrics, range, selected, compare, scroll } = useStatistics();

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
  if (!known.value || !s || s.status === '不可用')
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
      @click="scroll"
    >
      <span>{{ label }}</span><b :key="value(metrics, k)">{{
        known ? prefix + fmt(value(metrics, k)) : '—'
      }}</b><small>{{ selected === '今日' && !compare ? '较昨日' : '较上期' }}
        <span>{{ change(k) }}</span></small>
    </button>
  </section>
  <div v-if="analysis" class="toolbar muted small">
    原始提交 {{ known ? metrics.raw : '—' }} · 净增行数
    {{ known ? metrics.add - metrics.del : '—' }} · 变更文件 {{ known ? metrics.files : '—' }} ·
    累计文件变更 {{ known ? metrics.touches : '—' }} <span class="grow" />对比
    {{ range.join(' ~ ') }}
  </div>
</template>

<style scoped>
.metrics {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  padding: 20px 0;
  border-block: 1px solid var(--line);
}
button.metric {
  display: block;
  text-align: left;
  padding: 0 0 0 clamp(12px, 2vw, 28px);
  background: none;
  border: 0;
  border-radius: 0;
  border-left: 1px solid var(--line);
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
  font:
    500 clamp(17px, 2vw, 27px)/1.3 Consolas,
    monospace;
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
@media (prefers-reduced-motion: no-preference) {
  .metric b {
    animation: rise 0.24s ease-out;
  }
  @keyframes rise {
    from {
      opacity: 0.4;
      transform: translateY(4px);
    }
  }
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
