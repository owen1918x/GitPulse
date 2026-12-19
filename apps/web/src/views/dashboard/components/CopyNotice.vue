<script setup lang="ts">
import { copyPairs } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { ChevronDown, CopyCheck } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { revision, useApp } from '@/client';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/components/ui';
import { statisticsCache } from '../composables/statisticsCache';
import { useStatistics } from '../composables/useStatistics';
import ProjectRelations from './ProjectRelations.vue';

const { stats, enabled } = useStatistics();
const { state, filter, post } = useApp();
const open = ref(false);
const overlaps = useQuery({
  queryKey: computed(() => ['shared-history', revision.value, { ...filter }]),
  queryFn: () => post<{ a: string, b: string, count: number }[]>('/stats/shared', { filter }),
  enabled,
  retry: false,
  ...statisticsCache,
});
const pairs = computed(() => copyPairs(
  state.projects,
  (overlaps.data.value ?? []).map(({ a, b, count }) => ({ main: a, copies: [b], count })),
  state.config.separate,
  id => stats.value.projects[id]?.count ?? 0,
  id => Object.hasOwn(stats.value.projects, id),
));
const involved = computed(() => new Set(pairs.value.flatMap(p => [p.main, p.copy])).size);
</script>

<template>
  <Popover v-if="pairs.length" v-model:open="open">
    <PopoverTrigger as-child>
      <Button variant="ghost" class="copies">
        <CopyCheck :size="14" />{{ involved }} 个项目可能重复统计<ChevronDown :size="12" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" class="relation-sheet" aria-label="项目关系">
      <h3>这些项目包含相同的提交</h3>
      <p>相同提交现在会分别计入每个项目，统计数字可能偏高。请选择它们的关系，统计会按选择处理。</p>
      <ProjectRelations :pairs="pairs" @done="open = false" />
    </PopoverContent>
  </Popover>
</template>

<style scoped>
.copies {
  width: auto;
  gap: 5px;
  padding-inline: 7px;
  font-size: 12px;
  color: var(--sub);
}
.copies svg:first-child {
  color: #a15d0a;
}
.dark .copies svg:first-child {
  color: #efb469;
}
</style>
