<script setup lang="ts">
import { FilePenLine, List } from 'lucide-vue-next';
import { ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useApp } from '@/client';
import { Button } from '@/components/ui';
import DetailSplit from '@/layouts/DetailSplit.vue';
import { provideStatistics } from '../composables/useStatistics';
import CommitList from './CommitList.vue';

import CopyNotice from './CopyNotice.vue';
import CoverageNotice from './CoverageNotice.vue';
import MetricStrip from './MetricStrip.vue';
import StatisticsDrill from './StatisticsDrill.vue';
import StatsFilters from './StatsFilters.vue';

import TrendCharts from './TrendCharts.vue';

const props = defineProps<{ analysis: boolean }>();
const { drill, showAll, isPlaceholderData } = provideStatistics(props.analysis);
const { filter } = useApp();
const router = useRouter();
const route = useRoute();
watch(() => route.query.commits, async (value) => {
  if (value !== '1' || route.path !== '/analytics')
    return;
  const query = { ...route.query };
  delete query.commits;
  await router.replace({ query });
  if (route.path === '/analytics')
    showAll();
}, { immediate: true });
const filters = ref<InstanceType<typeof StatsFilters>>();
</script>

<template>
  <div class="desktop-page dash">
    <StatisticsDrill v-if="drill" /><div v-show="!drill" class="page-head">
      <div class="toolbar">
        <h1>统计分析</h1>
        <p class="muted small">
          {{ filter.from }}<template v-if="filter.to !== filter.from">
            至 {{ filter.to }}
          </template>
        </p>
        <CoverageNotice @extend="filters?.expandIndex()" /><CopyNotice />
      </div>
      <div class="toolbar">
        <Button variant="outline" @click="showAll()">
          <List />提交明细
        </Button>
        <Button variant="default" @click="router.push('/reports?new=1&source=analytics')">
          <FilePenLine />生成报告
        </Button>
      </div>
    </div>
    <DetailSplit v-show="!drill">
      <div class="analytics-content">
        <StatsFilters ref="filters" />
        <div v-if="isPlaceholderData" class="updating" role="status">
          <span>更新中 · 暂示上次结果</span>
        </div>
        <div class="results" :inert="isPlaceholderData">
          <MetricStrip />
          <TrendCharts />
          <slot />
        </div>
        <CommitList v-if="!drill" />
      </div>
      <template #detail>
        <div class="results" :inert="isPlaceholderData">
          <slot name="detail" />
        </div>
      </template>
    </DetailSplit>
  </div>
</template>

<style scoped>
.results {
  display: contents;
}
.results[inert] > :deep(*) {
  opacity: 0.55;
}
.updating span {
  background: var(--raised);
  padding: 4px 10px;
  border: 1px solid var(--edge);
  border-radius: var(--radius-sm);
  display: block;
  box-shadow: var(--floating-shadow);
}
.updating {
  position: sticky;
  top: 4px;
  align-self: center;
  z-index: 2;
  height: 0;
  margin-bottom: -16px;
  font-size: 12px;
  color: var(--sub);
  pointer-events: none;
}
.analytics-content {
  padding: var(--page-y) var(--page-x);
  display: flex;
  flex-direction: column;
  gap: 16px;
  min-width: 0;
  container-type: inline-size;
}
.page-head p {
  margin: 0;
}
.analytics-content :deep(.metrics) {
  border-bottom: 0;
  padding: 16px 0 0;
}
.analytics-content :deep(button.metric) {
  padding: 4px clamp(6px, 1.5cqw, 16px);
  font-variant-numeric: tabular-nums;
}
.analytics-content :deep(button.metric small) {
  position: static;
  opacity: 1;
  display: block;
  margin-top: 3px;
}
.analytics-content :deep(button.metric b) {
  font:
    600 clamp(17px, 3cqw, 25px)/1.35 'Segoe UI',
    sans-serif;
  margin-top: 3px;
  font-variant-numeric: tabular-nums;
}
.analytics-content :deep(.metric:hover) {
  background: var(--side);
}
.analytics-content :deep(.split:not(.full)) {
  padding-block: 16px;
  border-block: var(--hairline) solid var(--color-border);
}
@container (max-width:479px) {
  .analytics-content :deep(.metrics) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 15px;
  }
  .analytics-content :deep(button.metric:nth-child(odd)) {
    border: none;
  }
}
</style>
