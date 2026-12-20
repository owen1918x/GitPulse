<script setup lang="ts">
import type { Week } from '../composables/useWeek';
import { computed } from 'vue';
import { useStatistics } from '../composables/useStatistics';
import MiniTrend from './MiniTrend.vue';

const props = defineProps<{ week: Week }>();
const { today, selected, metrics, known, showDetail } = useStatistics();
const metricsList = [
  ['提交', 'count', '--blue'],
  ['新增行数', 'add', '--green'],
  ['删除行数', 'del', '--red'],
] as const;
const lines = computed(() =>
  metricsList.map(([label, key, color]) => ({
    sort: key === 'count' ? undefined : key,
    label: key === 'count' ? (selected.value === '今日' ? '今日提交' : '有效提交') : label,
    value: known.value ? metrics.value[key].toLocaleString('zh-CN') : '—',
    color,
    values: props.week.days.filter(d => d.date <= today.value).map(d => d[key]),
  })),
);
</script>

<template>
  <div class="metrics">
    <button v-for="m in lines" :key="m.label" class="number" :disabled="!known" :title="`${m.label}明细`" @click="showDetail({ title: `${m.label}明细`, sort: m.sort })">
      <span>{{ m.label }}</span><b>{{ m.value }}</b>
      <MiniTrend v-if="week.status === '完整' && m.values.length > 1" :values="m.values" :color="m.color" />
    </button>
  </div>
</template>

<style scoped>
.metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border-bottom: var(--hairline) solid var(--color-border);
  margin-inline: calc(-1 * var(--page-x));
  padding-block: 23px;
  container-type: inline-size;
}
.number:hover span {
  color: var(--blue);
}
.number {
  display: block;
  border: 0;
  border-radius: 0;
  background: transparent;
  padding-block: 0;
  text-align: left;
  padding-inline: var(--page-x);
  position: relative;
  font-size: 13px;
  color: var(--sub);
}
.number + .number {
  border-left: var(--hairline) solid var(--color-border);
}
.number b {
  position: relative;
  display: inline-block;
  margin-top: 7px;
  font-size: clamp(16px, 3.7cqw, 27px);
  font-weight: 550;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.03em;
  line-height: 1.2;
  color: var(--ink);
  z-index: 1;
  background: var(--paper);
}
.number span {
  display: block;
}
@container (max-width:530px) {
  .number {
    padding-inline: 8%;
  }
  .number span {
    font-size: 12px;
  }
  .number :deep(.spark) {
    display: none;
  }
}
</style>
