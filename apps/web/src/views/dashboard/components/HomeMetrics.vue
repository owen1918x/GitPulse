<script setup lang="ts">
import type { Week } from '../composables/useWeek';
import { computed } from 'vue';
import { useStatistics } from '../composables/useStatistics';
import MiniTrend from './MiniTrend.vue';

const props = defineProps<{ week: Week }>();
const { today, selected, metrics, known } = useStatistics();
const metricsList = [
  ['提交', 'count', '--blue'],
  ['新增行数', 'add', '--green'],
  ['删除行数', 'del', '--red'],
] as const;
const lines = computed(() =>
  metricsList.map(([label, key, color]) => ({
    label: key === 'count' ? (selected.value === '今日' ? '今日提交' : '有效提交') : label,
    value: known.value ? metrics.value[key].toLocaleString('zh-CN') : '—',
    color,
    values: props.week.days.filter(d => d.date <= today.value).map(d => d[key]),
  })),
);
</script>

<template>
  <div class="metrics">
    <div v-for="m in lines" :key="m.label" class="number">
      <span>{{ m.label }}</span><b>{{ m.value }}</b>
      <MiniTrend v-if="week.available && m.values.length > 1" :values="m.values" :color="m.color" />
    </div>
  </div>
</template>

<style scoped>
.metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  border: 1px solid var(--line);
  border-radius: 12px;
  padding-block: 22px;
  box-shadow: var(--shadow);
  container-type: inline-size;
}
.number {
  padding-inline: 12%;
  position: relative;
  font-size: 13px;
  color: var(--sub);
}
.number + .number {
  border-left: 1px solid var(--line);
}
.number b {
  position: relative;
  display: inline-block;
  margin-top: 7px;
  font-size: clamp(16px, 3.7cqw, 30px);
  letter-spacing: -0.04em;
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
