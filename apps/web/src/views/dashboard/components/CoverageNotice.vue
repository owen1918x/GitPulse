<script setup lang="ts">
import { ArrowUpRight, ChevronDown, Database, GitBranch } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import { Button, Popover, PopoverContent, PopoverTrigger } from '@/components/ui';
import { useStatistics } from '../composables/useStatistics';

defineEmits<{ extend: [] }>();
const { stats, error, retry, isFetching } = useStatistics();
const open = ref(false);
const { state } = useApp();
const paths = computed(() => new Map(state.projects.map(p => [p.id, p.path])));
const duplicateNames = computed(() => {
  const names = new Set<string>();
  const duplicates = new Set<string>();
  for (const p of state.projects) {
    if (names.has(p.name))
      duplicates.add(p.name);
    names.add(p.name);
  }
  return duplicates;
});
const entries = computed(() => stats.value.coverageIssues?.length
  ? stats.value.coverageIssues
  : stats.value.warnings.map(reason => ({
      projectId: '',
      projectName: '',
      reason,
      kind: 'source',
    })));
const affected = computed(() => new Set(entries.value.map(item => item.projectId)));
const label = computed(() => {
  if (error.value || stats.value.status === '不可用')
    return '统计不可用';
  if (affected.value.size && !affected.value.has(''))
    return `${affected.value.size} 个项目数据不完整`;
  return '统计数据不完整';
});
</script>

<template>
  <Popover v-if="error || entries.length" v-model:open="open">
    <PopoverTrigger as-child>
      <Button variant="ghost" class="coverage" :class="{ unavailable: error || stats.status === '不可用' }">
        <Database :size="14" />{{ label }}<ChevronDown :size="12" />
      </Button>
    </PopoverTrigger>
    <PopoverContent align="start" class="coverage-sheet" aria-label="数据覆盖详情">
      <h3>{{ label }}</h3>
      <template v-if="error">
        <p role="alert">
          {{ error.message }}
        </p>
        <Button variant="outline" :disabled="isFetching" @click="retry">
          重新查询
        </Button>
      </template>
      <ul v-else>
        <li v-for="(item, i) in entries" :key="i">
          <router-link v-if="item.projectId" :to="{ path: '/projects', query: { id: item.projectId } }" @click="open = false">
            <GitBranch :size="14" /><span>{{ item.projectName }}<template v-if="duplicateNames.has(item.projectName)"> · {{ paths.get(item.projectId) }}</template></span><ArrowUpRight :size="13" />
          </router-link>
          <strong v-else-if="item.projectName">{{ item.projectName }}</strong>
          <p>{{ item.reason }}</p>
        </li>
      </ul>
      <div v-if="!error && entries.some(item => item.kind === 'range')" class="toolbar">
        <Button variant="outline" @click="open = false; $emit('extend')">
          补充此日期范围的索引
        </Button>
        <router-link to="/settings?tab=统计规则" @click="open = false">调整索引范围</router-link>
      </div>
    </PopoverContent>
  </Popover>
</template>

<style scoped>
.coverage {
  width: auto;
  gap: 5px;
  padding-inline: 7px;
  font-size: 12px;
  color: var(--sub);
}
.coverage svg:first-child {
  color: #a15d0a;
}
.dark .coverage svg:first-child {
  color: #efb469;
}
.coverage.unavailable,
.coverage.unavailable svg:first-child {
  color: var(--red);
}
:global(.coverage-sheet[data-slot='popover-content']) {
  width: min(364px, 92vw);
  max-height: min(420px, var(--reka-popover-content-available-height));
  overflow: auto;
  font-size: 13px;
  overflow-wrap: anywhere;
}
.coverage-sheet h3 {
  font-size: 14px;
}
.coverage-sheet ul {
  padding: 0;
  margin: 0;
  list-style: none;
}
.coverage-sheet li {
  padding-top: 12px;
}
.coverage-sheet li + li,
.coverage-sheet .toolbar {
  margin-top: 12px;
  border-top: var(--hairline) solid var(--color-border);
}
.coverage-sheet .toolbar {
  padding-top: 12px;
}
.coverage-sheet p {
  color: var(--sub);
  line-height: 1.6;
  margin: 5px 0 0;
}
.coverage-sheet a {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--blue);
}
.coverage-sheet svg {
  flex-shrink: 0;
}
</style>
