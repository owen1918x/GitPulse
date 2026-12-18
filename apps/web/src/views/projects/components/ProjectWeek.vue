<script setup lang="ts">
import type { Filter, Stats } from '@gitpulse/shared';
import { iso } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { eachDayOfInterval, parseISO } from 'date-fns';
import { computed } from 'vue';
import { post, revision } from '@/client';

const props = defineProps<{ range: Filter }>();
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
    const lines = daily[key] || 0;
    return { key, lines, height: Math.max(1, (lines / peak) * 76) };
  });
});
</script>

<template>
  <h3>近 7 天</h3>
  <p v-if="isPending" class="empty" role="status">
    正在读取统计…
  </p>
  <p v-else-if="error || !data || data.status === '不可用'" class="empty">
    {{ error?.message || data?.warnings[0] || '暂时没有可用统计' }}
  </p>
  <template v-else>
    <div class="toolbar totals">
      <strong>{{ data.metrics.count }}</strong>提交<strong>{{
        data.metrics.add + data.metrics.del
      }}</strong>行变更
    </div>
    <div class="mini" aria-label="每日变更行数">
      <div v-for="(d, i) in days" :key="d.key" :title="`${d.key} · ${d.lines} 行变更`">
        <span :style="{ height: `${d.height}px`, animationDelay: `${i * 24}ms` }" />
        <small>{{ d.key.slice(-2) }}</small>
        <span class="sr-only">{{ d.lines }} 行变更</span>
      </div>
    </div>
    <p v-if="data.status !== '完整'" class="warning">
      {{ data.warnings[0] || data.status }}
    </p>
  </template>
</template>

<style scoped>
h3 {
  font-size: 13px;
}
.totals {
  color: var(--sub);
  margin-top: 8px;
  font-size: 12px;
  align-items: baseline;
}
.totals strong {
  font-size: 23px;
  color: var(--ink);
}
.mini {
  height: 112px;
  display: flex;
  gap: 6%;
  margin: 15px 0 21px;
}
.mini div {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  gap: 6px;
}
.mini span:first-child {
  width: 100%;
  border-radius: 3px;
  background: var(--blue);
  opacity: 0.77;
  transform-origin: bottom;
}
.mini div:hover span:first-child {
  opacity: 1;
}
@media (prefers-reduced-motion: no-preference) {
  .mini span:first-child {
    animation: rise 0.32s cubic-bezier(0.22, 0.68, 0.3, 1) backwards;
    transition: height 0.2s;
  }
  @keyframes rise {
    from {
      transform: scaleY(0.03);
    }
  }
}
</style>
