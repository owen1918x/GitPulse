<script setup lang="ts">
import { ChevronDown, FilePenLine, Plus, SlidersHorizontal } from 'lucide-vue-next';
import { computed } from 'vue';
import { useRouter } from 'vue-router';
import { useApp } from '@/client';
import { Button, SelectField } from '@/components/ui';
import { openQuick } from '@/layouts/desktop';
import DetailSplit from '@/layouts/DetailSplit.vue';
import CommitList from './components/CommitList.vue';
import ContributionGrid from './components/ContributionGrid.vue';
import HomeDetail from './components/HomeDetail.vue';
import HomeMetrics from './components/HomeMetrics.vue';
import MetricStrip from './components/MetricStrip.vue';
import StatsFilters from './components/StatsFilters.vue';
import TrendCharts from './components/TrendCharts.vue';
import Welcome from './components/Welcome.vue';
import { provideStatistics } from './composables/useStatistics';
import { useWeek } from './composables/useWeek';

const { enabled, today, selected, stats, expanded, search } = provideStatistics(false);
const { state, filter } = useApp();
const week = useWeek({ enabled, today });
const router = useRouter();
const projectOptions = computed(() => [
  { label: '全部项目', value: '' },
  ...state.projects.filter(p => p.enabled && !p.link).map(p => ({ label: p.name, value: p.id })),
]);
const title = computed(() =>
  filter.from === filter.to && filter.from
    ? new Date(`${filter.from}T12:00:00`).toLocaleDateString('zh-CN', {
        month: 'long',
        day: 'numeric',
        weekday: 'long',
      })
    : `${filter.from} 至 ${filter.to}`,
);
const scope = computed(() =>
  [filter.people.join('、'), filter.team, filter.tag, filter.group].filter(Boolean).join(' · '),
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
    <div class="page-head">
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
      </div>
      <div class="toolbar">
        <Button variant="outline" @click="openQuick()">
          <Plus />记录工作
        </Button><Button variant="default" @click="router.push(hasReport ? '/reports' : '/reports?new=1')">
          <FilePenLine />{{
            hasReport ? '查看日报' : selected === '今日' ? '生成日报' : '生成报告'
          }}
        </Button>
      </div>
    </div>
    <DetailSplit>
      <div class="home">
        <Welcome />
        <StatsFilters />
        <template v-if="expanded">
          <MetricStrip /><TrendCharts /><ContributionGrid />
        </template>
        <HomeMetrics v-else :week="week" />
        <div class="toolbar heading">
          <h2>提交动态</h2>
          <small class="count">{{ stats.total }}</small><span class="grow" />
          <Button
            v-if="scope && !expanded"
            variant="link"
            class="scope"
            :title="scope"
            @click="toggle"
          >
            <span class="ellipsis">{{ scope === state.config.me ? '本人' : scope }}</span>
          </Button>
          <SelectField
            v-if="!expanded"
            aria-label="筛选项目"
            :options="projectOptions"
            :model-value="
              filter.ids.length === 1 ? filter.ids[0] : filter.ids.length ? undefined : ''
            "
            :placeholder="`已选 ${filter.ids.length} 项`"
            @update:model-value="id => (filter.ids = id ? [id] : [])"
          >
            <template #icon>
              <SlidersHorizontal />
            </template>
          </SelectField>
          <Button v-else variant="outline" @click="toggle">
            收起筛选
          </Button>
        </div>
        <CommitList />
      </div>
      <template #detail>
        <HomeDetail :week="week" />
      </template>
    </DetailSplit>
  </div>
</template>

<style scoped>
.home {
  padding: var(--page-y, 24px) var(--page-x, 30px);
  min-width: 0;
}
.home > :not(.heading, .metrics, .split) {
  margin-bottom: 16px;
}
.heading {
  margin: 21px 0 12px;
}
.heading :deep([data-slot='select-trigger']) {
  max-width: 180px;
  min-height: 30px;
  height: 30px;
  font-size: 12px;
}
.count {
  background: var(--soft);
  color: var(--sub);
  border-radius: 6px;
  padding: 1px 7px;
}
.scope,
.date {
  width: auto;
  padding-inline: 4px;
  font-weight: 400;
  color: var(--sub);
}
.scope {
  max-width: 35%;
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
    padding: 12px;
  }
  .heading {
    gap: 6px;
  }
}
</style>
