<script setup lang="ts">
import { ChevronDown, FilePenLine, Plus } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { useApp } from '@/client';
import { Button } from '@/components/ui';
import { openQuick } from '@/layouts/desktop';
import DetailSplit from '@/layouts/DetailSplit.vue';
import CommitList from './components/CommitList.vue';
import ContributionGrid from './components/ContributionGrid.vue';
import CoverageNotice from './components/CoverageNotice.vue';
import HomeDetail from './components/HomeDetail.vue';
import HomeMetrics from './components/HomeMetrics.vue';
import MetricStrip from './components/MetricStrip.vue';
import QuickFilters from './components/QuickFilters.vue';
import StatisticsDrill from './components/StatisticsDrill.vue';
import StatsFilters from './components/StatsFilters.vue';
import TrendCharts from './components/TrendCharts.vue';
import Welcome from './components/Welcome.vue';
import { provideStatistics } from './composables/useStatistics';
import { useWeek } from './composables/useWeek';

const { drill, enabled, today, selected, detailCount, expanded, search } = provideStatistics(false);
const { state, filter } = useApp();
const week = useWeek({ enabled, today });
const router = useRouter();
const filters = ref<InstanceType<typeof StatsFilters>>();
const title = computed(() =>
  filter.from === filter.to && filter.from
    ? new Date(`${filter.from}T12:00:00`).toLocaleDateString('zh-CN', {
        month: 'long',
        day: 'numeric',
        weekday: 'long',
      })
    : `${filter.from} 至 ${filter.to}`,
);
const hasReport = computed(
  () =>
    selected.value === '今日'
    && state.reports[0]?.kind === '日报'
    && state.reports[0].filter.from === today.value,
);
function toggle() {
  expanded.value = !expanded.value;
  if (!expanded.value)
    search.value = '';
}
</script>

<template>
  <div class="desktop-page">
    <div v-show="!drill" class="page-head">
      <div class="toolbar">
        <h1>工作台</h1>
        <Button
          variant="link"
          class="date"
          aria-label="日期、人员和高级筛选"
          :aria-expanded="expanded"
          @click="toggle"
        >
          {{ title }}<ChevronDown />
        </Button>
        <CoverageNotice @extend="filters?.expandIndex()" />
      </div>
      <div class="toolbar">
        <Button variant="outline" @click="openQuick()">
          <Plus />记录工作
        </Button><Button variant="default" @click="router.push(hasReport ? '/reports' : '/reports?new=1&source=home')">
          <FilePenLine />{{
            hasReport ? '查看日报' : selected === '今日' ? '生成日报' : '生成报告'
          }}
        </Button>
      </div>
    </div>
    <StatisticsDrill v-if="drill" />
    <DetailSplit v-show="!drill">
      <div class="home">
        <Welcome />
        <StatsFilters ref="filters" />
        <template v-if="expanded">
          <MetricStrip /><TrendCharts /><ContributionGrid />
        </template>
        <HomeMetrics v-else :week="week" />
        <div class="toolbar heading">
          <h2>提交动态</h2>
          <small class="count">{{ detailCount }}</small><span class="grow" />
          <QuickFilters v-if="!expanded" />
          <Button v-else variant="outline" @click="toggle">
            收起筛选
          </Button>
        </div>
        <CommitList v-if="!drill" />
      </div>
      <template #detail>
        <HomeDetail :week="week" />
      </template>
    </DetailSplit>
  </div>
</template>

<style scoped>
.home {
  container-type: inline-size;
  padding: 0 var(--page-x) var(--page-y);
  min-width: 0;
}
.home > :not(.heading, .metrics, .split) {
  margin-block: 16px;
}
.heading {
  margin: 14px 0;
}

.count {
  color: var(--sub);
}
.date {
  width: auto;
  padding-inline: 4px;
  font-weight: 400;
  color: var(--sub);
}

.home :deep(.split:not(.full)) {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 16px;
}
.home :deep(.split > div) {
  min-width: 0;
}
@media (max-width: 680px) {
  .home {
    --page-x: 12px;
    padding: 0 12px;
  }
  .heading {
    gap: 6px;
  }
}
</style>
