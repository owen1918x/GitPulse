<script setup lang="ts">
import { useApp } from '@/client';
import FilterPicker from './FilterPicker.vue';
import { useFilterOptions } from './useFilterOptions';

const { filter } = useApp();
const { projectOptions, peopleOptions, selfLabel, issue } = useFilterOptions();
</script>

<template>
  <div class="toolbar quick-filters">
    <small v-if="issue" class="ellipsis danger" :title="issue">{{ issue }}</small>
    <FilterPicker v-model="filter.people" label="人员" :fallback-label="selfLabel" :options="peopleOptions" direct />
    <FilterPicker v-model="filter.ids" label="项目" :options="projectOptions" direct />
  </div>
</template>

<style scoped>
.quick-filters {
  max-width: min(65%, 380px);
  flex-wrap: nowrap;
  width: min(65%, 350px);
  min-width: 0;
}
.quick-filters :deep(.picker) {
  height: 30px;
  max-width: 172px;
  flex: 1;
  min-width: 65px;
  font-size: 12px;
  flex-shrink: 1;
}
</style>
