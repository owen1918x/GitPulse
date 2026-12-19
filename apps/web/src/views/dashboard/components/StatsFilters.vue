<script setup lang="ts">
import { iso } from '@gitpulse/shared';
import { parseISO, subDays } from 'date-fns';
import { useApp } from '@/client';
import { confirm as confirmAction } from '@/services/dialog';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';

import AnalysisFilters from './AnalysisFilters.vue';
import { useFilterOptions } from './useFilterOptions';

const { analysis, expanded, today } = useStatistics();
const { filter, state, post, notify, save } = useApp();
const { projectOptions, peopleOptions, groups, tags, teams, issue } = useFilterOptions();
async function expandIndex() {
  const from = filter.from;
  if (
    !from
    || from > today.value
    || !(await confirmAction(
      `将所有启用项目的索引起点至少扩展到 ${from}，并启动同步。`,
      '扩展索引范围？',
      '扩展并同步',
    ))
  ) {
    return;
  }
  const since = state.config.since;
  const previous = /^\d+$/.test(since)
    ? iso(subDays(parseISO(today.value), Number(since) - 1))
    : since;
  if (since !== '0' && from < previous) {
    state.config.since = from;
    await save();
  }
  await post('/sync', {});
  notify('正在补充索引，可在任务中心查看进度');
}
defineExpose({ expandIndex });
</script>

<template>
  <AnalysisFilters
    v-if="analysis || expanded" :issue="issue"
    :projects="projectOptions"
    :people="peopleOptions"
    :groups="groups"
    :teams="teams"
    :tags="tags"
  />
</template>
