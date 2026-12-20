<script setup lang="ts">
import type { Filter, Stats } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { computed } from 'vue';
import { revision, useApp } from '@/client';
import { SelectField } from '@/components/ui';
import FilterPicker from './FilterPicker.vue';
import { useOptions } from './useFilterOptions';

const props = defineProps<{ filter: Pick<Filter, 'ids' | 'people' | 'team' | 'tag' | 'group'> }>();
const scope = computed(() => props.filter);
const { filter: base, post } = useApp();
const { data } = useQuery({
  queryKey: computed(() => ['scope-authors', revision.value]),
  queryFn: () => post<Stats>('/stats', { summary: true, filter: { ...base, from: base.to, ids: [], people: [], team: '', group: '', tag: '' } }),
  staleTime: 30000,
});
const { projectOptions, peopleOptions, selfLabel, teams, tags, groups, issue } = useOptions(scope, computed(() => ({ people: data.value?.people ?? [] })));
</script>

<template>
  <div class="scope-fields">
    <div><span>人员</span><FilterPicker v-model="scope.people" direct label="人员" :fallback-label="selfLabel" :options="peopleOptions" /></div>
    <div><span>项目</span><FilterPicker v-model="scope.ids" direct label="项目" :options="projectOptions" /></div>
    <div><span>分组</span><SelectField v-model="scope.group" aria-label="项目分组" :options="[{ label: '全部分组', value: '' }, ...groups]" /></div>
    <div><span>团队</span><SelectField v-model="scope.team" aria-label="所属团队" :options="[{ label: '全部团队', value: '' }, ...teams]" /></div>
    <div><span>标签</span><SelectField v-model="scope.tag" aria-label="项目标签" :options="[{ label: '全部标签', value: '' }, ...tags]" /></div>
    <small v-if="issue" class="danger">{{ issue }}</small>
  </div>
</template>

<style scoped>
.scope-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(180px, 100%), 1fr));
  gap: 10px;
  min-width: 0;
  font-size: 13px;
}
.scope-fields > div {
  display: grid;
  align-items: center;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 8px;
  color: var(--sub);
}
.scope-fields :deep(button) {
  width: 100%;
  color: var(--ink);
}
</style>
