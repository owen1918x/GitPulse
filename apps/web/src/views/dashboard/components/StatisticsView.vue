<script setup lang="ts">
import { FilePenLine } from 'lucide-vue-next';
import { useRouter } from 'vue-router';
import { useApp } from '@/client';
import { Button } from '@/components/ui';
import DetailSplit from '@/layouts/DetailSplit.vue';
import { provideStatistics } from '../composables/useStatistics';
import CommitList from './CommitList.vue';

import MetricStrip from './MetricStrip.vue';
import StatsFilters from './StatsFilters.vue';
import TrendCharts from './TrendCharts.vue';

const props = defineProps<{ analysis: boolean }>();
provideStatistics(props.analysis);
const { filter } = useApp();
const router = useRouter();
</script>

<template>
  <div class="desktop-page dash">
    <div class="page-head">
      <div class="toolbar">
        <h1>统计分析</h1>
        <p class="muted small">
          {{ filter.from }} 至 {{ filter.to }} · 按作者时间统计
        </p>
      </div>
      <Button variant="default" @click="router.push('/reports?new=1')">
        <FilePenLine />生成报告
      </Button>
    </div>
    <DetailSplit>
      <div class="analytics-content">
        <StatsFilters />
        <MetricStrip />
        <TrendCharts />
        <slot />
        <CommitList />
      </div>
      <template #detail>
        <slot name="detail" />
      </template>
    </DetailSplit>
  </div>
</template>

<style scoped>
.analytics-content {
  padding: var(--page-y) var(--page-x);
  display: flex;
  flex-direction: column;
  gap: 20px;
  container-type: inline-size;
}
.page-head p {
  margin: 0;
}
.analytics-content :deep(.metrics) {
  border: 1px solid var(--line);
  border-radius: 12px;
  padding: 18px 12px;
}
.analytics-content :deep(button.metric) {
  padding-left: clamp(10px, 2cqw, 24px);
}
.analytics-content :deep(button.metric small) {
  position: static;
  opacity: 1;
}
.analytics-content :deep(button.metric b) {
  font:
    600 clamp(17px, 3cqw, 26px)/1.45 'Segoe UI',
    sans-serif;
  margin-top: 4px;
}
.analytics-content :deep(.metric:hover) {
  background: var(--side);
}
.analytics-content :deep(.split:not(.full)) {
  padding-block: 20px;
  border-block: 1px solid var(--line);
}
.analytics-content :deep(.filters) {
  gap: 7px;
}
.analytics-content :deep(.grid2 .panel) {
  padding: 0;
  border: 0;
  box-shadow: none;
}
.analytics-content :deep(.grid2) {
  padding-block: 20px;
  border-block: 1px solid var(--line);
}
@container (max-width:660px) {
  .analytics-content :deep(.grid2) {
    grid-template-columns: 1fr;
  }
}
@container (max-width:539px) {
  .analytics-content :deep(.metrics) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 15px;
  }
  .analytics-content :deep(.metric:nth-child(odd)) {
    border: none;
  }
}
</style>
