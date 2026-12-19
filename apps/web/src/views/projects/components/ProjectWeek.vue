<script setup lang="ts">
import type { Filter, Stats } from '@gitpulse/shared';
import { iso } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { eachDayOfInterval, parseISO } from 'date-fns';
import { computed } from 'vue';
import { post, revision } from '@/client';

const props = defineProps<{ range: Filter, additionalWarning: (stats: Stats) => string | undefined }>();
const { data, isPending, error } = useQuery({
  queryKey: computed(() => ['project-week', revision.value, props.range]),
  queryFn: () => post<Stats>('/stats', { summary: true, filter: props.range }),
  staleTime: 30000,
  retry: false,
});
const days = computed(() => {
  const daily = data.value?.daily ?? {};
  const peak = Math.max(1, ...Object.values(daily));
  return eachDayOfInterval({
    start: parseISO(props.range.from),
    end: parseISO(props.range.to),
  }).map((date) => {
    const key = iso(date);
    const lines = daily[key] ?? (data.value?.status === '完整' ? 0 : undefined);
    return { key, lines, width: ((lines ?? 0) / peak) * 100 };
  });
});
</script>

<template>
  <h3>近 7 天</h3>
  <p v-if="isPending" class="muted" role="status">
    正在读取统计…
  </p>
  <p v-else-if="error || !data || data.status === '不可用'" class="muted" role="status">
    {{ error?.message || (data && additionalWarning(data)) || '近七天统计不可用' }}
  </p>
  <template v-else>
    <p v-if="!data.metrics.count" class="muted">
      {{ data.status === '完整' ? '近七天暂无有效提交' : '当前索引中暂无近七天的提交' }}
    </p>
    <template v-else>
      <div class="totals">
        <div><strong>{{ data.metrics.count }}</strong>提交</div>
        <div><strong>{{ data.metrics.add + data.metrics.del }}</strong>行变更</div>
      </div>
      <ul aria-label="每日变更行数">
        <li v-for="d in days" :key="d.key" :title="`${d.key} · ${d.lines === undefined ? '数据未知' : `${d.lines} 行变更`}`">
          <time :datetime="d.key">{{ d.key.slice(5).replace('-', '/') }}</time>
          <div><span v-if="d.lines" :style="{ width: `${d.width}%` }" /></div>
          <b>{{ d.lines ?? '—' }}</b>
        </li>
      </ul>
    </template>
    <p v-if="data.status !== '完整' && (additionalWarning(data) || !data.warnings.length)" class="warning">
      {{ additionalWarning(data) || data.status }}
    </p>
  </template>
</template>

<style scoped>
h3 {
  font-size: 13px;
}
.totals {
  display: flex;
  flex-wrap: wrap;
  gap: 4px 20px;
  margin-block: 6px 12px;
  color: var(--sub);
  font-size: 12px;
}
.totals strong {
  font-size: 19px;
  margin-right: 5px;
  color: var(--ink);
}
ul {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) minmax(4ch, auto);
  column-gap: 10px;
  padding: 0;
  margin: 0;
  font-size: 12px;
}
li {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: center;
  padding-block: 4px;
  color: var(--sub);
}
li div {
  height: 6px;
  background: var(--soft);
  border-radius: 2px;
}
li span {
  display: block;
  min-width: 2px;
  height: 100%;
  border-radius: inherit;
  background: var(--blue);
  transform-origin: left;
}
li b {
  text-align: right;
  color: var(--ink);
  font-weight: 500;
}
</style>
