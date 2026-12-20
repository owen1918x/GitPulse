<script setup lang="ts">
import { ArrowRight, Box, ChartColumn, ChartSpline } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import Chart from '@/components/charts/Chart.vue';
import { Checkbox, SelectField } from '@/components/ui';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import { formatCount as fmt } from '@/utils/formatCount';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';
import { sumDates } from '../composables/buckets';
import ContributionGrid from './ContributionGrid.vue';

const {
  analysis,
  days,
  prior,
  distribution,
  graph,
  partialTrend,
  stats,
  compare: customComparison,
  range,
  known,
  isFetching,
  grain,
  resolution,
  selectProject,
  selectDate,
} = useStatistics();

const { state } = useApp();
const grains = ['自动', '日', '周', '月', '季度'] as const;
const bars = ref(analysis);
const compare = ref(true);
const groupProjects = ref(false);
const multi = computed(() => groupProjects.value && !partialTrend.value);
const comparison = computed(() => customComparison.value ? '对比区间' : '上一周期');
const emptyLabel = computed(() => {
  if (!state.projects.some(project => project.enabled))
    return '添加或启用项目后查看变更趋势';
  if (isFetching.value)
    return '正在读取每日变更…';
  if (partialTrend.value)
    return '覆盖范围不完整，暂无可展示的变更';
  return known.value ? '当前范围暂无变更' : '每日变更暂不可用';
});
const byProject = computed(() =>
  distribution.value.flatMap(({ key: name, id }) => {
    const series = distribution.value.some(p => p.key === name && p.id !== id)
      ? `${name} · ${id.slice(0, 7)}`
      : name;
    return graph.value.map(({ key, end, label, dates }) => ({ end, label, series, projectId: id, key, value: sumDates(dates, stats.value.dimensions[`project:${id}`]) }));
  }),
);
function selectProjectDate(date: string, id: string, end?: string) {
  selectDate(date, end, id);
}
function selectPoint(date: string, end?: string) {
  selectDate(date, end, undefined, prior.value.some(point => point.date === date && point.end === end));
}
</script>

<template>
  <section class="split" :class="{ analysis }">
    <div>
      <div class="toolbar">
        <h2 class="grow">
          {{ analysis ? (grain === '日' ? '每日代码变更' : '代码变更趋势') : '代码变更趋势' }}
        </h2>
        <template v-if="analysis">
          <SelectField aria-label="时间粒度" :model-value="resolution" :options="grains.map(value => ({ value, label: value === '自动' ? `自动 · ${grain}` : `按${value}` }))" @update:model-value="resolution = $event" />
          <label v-if="!multi" :title="range.join(' 至 ')">
            <Checkbox v-model="compare" />{{ comparison }}
          </label>
          <label v-if="!partialTrend"><Checkbox v-model="groupProjects" />分项目</label>
        </template>
        <SelectField
          v-if="!analysis"
          v-model="days"
          aria-label="趋势区间"
          :options="[7, 14, 30, 90].map(value => ({ label: `近 ${value} 天`, value }))"
        />
        <SelectionRail v-if="!multi && !partialTrend" class="segment" aria-label="图表类型">
          <button aria-label="折线图" :aria-pressed="!bars" @click="bars = false">
            <ChartSpline />
          </button><button aria-label="柱状图" :aria-pressed="bars" @click="bars = true">
            <ChartColumn />
          </button>
        </SelectionRail>
      </div>
      <div v-if="analysis && !multi && graph.length" class="legend">
        <i />变更行数
        <template v-if="compare && prior.length">
          <i class="prior" />
          <button v-if="prior.length === 1" class="prior-day" :aria-label="`查看 ${prior[0].date} 的对比提交`" @click="selectPoint(prior[0].date, prior[0].end)">
            {{ prior[0].label }}
          </button>
          <span v-else>{{ range.join(' 至 ') }}</span>
        </template>
      </div>
      <div v-else-if="!analysis" class="legend">
        <i />变更行数<label><Checkbox v-model="compare" />上一周期</label>
      </div>
      <small v-if="partialTrend && graph.length" class="muted">仅展示已覆盖的日期与项目</small>
      <Chart
        v-if="multi && byProject.length"
        type="multi"
        :data="byProject"
        @project-date="selectProjectDate"
      /><Chart
        v-else-if="!multi && graph.length"
        :prior-label="analysis ? comparison : undefined"
        :data="graph"
        :prior="compare ? prior : undefined"
        :type="bars || partialTrend ? 'bar' : 'line'"
        @select="selectPoint"
      />
      <div v-else class="plot-empty">
        <span>{{ analysis ? emptyLabel : state.projects.length ? '暂无可展示的变更' : '添加项目后查看变更趋势' }}</span>
      </div>
      <ContributionGrid v-if="analysis" />
    </div>
    <div v-if="!analysis">
      <div class="toolbar">
        <h2 class="grow">
          项目贡献
        </h2>
        <router-link class="jump" to="/analytics?source=home">查看分析<ArrowRight :size="14" /></router-link>
      </div>
      <div v-if="distribution.length" class="ranks">
        <button
          v-for="p in distribution.slice(0, 5)"
          :key="p.id"
          @click="selectProject(p.id)"
        >
          <Box :size="15" /><span class="ellipsis grow">{{ p.key }}</span>{{ fmt(p.value)
          }}<i><b :style="{ width: `${(p.value / distribution[0].value) * 100}%` }" /></i>
        </button>
      </div>
      <div v-else class="empty pie">
        <Box /> 暂无项目数据
      </div>
    </div>
  </section>
</template>

<style scoped>
.analysis > div {
  container: trend / inline-size;
  min-width: 0;
}
.toolbar {
  flex-wrap: wrap;
}
.toolbar h2 {
  flex-basis: max-content;
  white-space: nowrap;
}
@container trend (width < 450px) {
  .analysis .toolbar h2 {
    flex-basis: 100%;
  }
}
.analysis .toolbar label {
  white-space: nowrap;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--sub);
  font-size: 12px;
}
.analysis .legend {
  margin: 6px 0 0;
  flex-wrap: wrap;
}
.analysis .legend .prior {
  background: none;
  border-top: 2px dashed var(--weak);
  margin-left: 12px;
  border-radius: 0;
}
.prior-day {
  padding: 0;
  color: inherit;
  background: none;
  border: 0;
  font-size: inherit;
}
.prior-day:hover {
  text-decoration: underline;
  color: var(--blue);
}
.analysis .plot-empty {
  min-height: 140px;
}
.legend,
.jump {
  display: flex;
  align-items: center;
  gap: 7px;
  color: var(--sub);
  font-size: 12px;
}
.legend {
  margin: 12px 0 4px;
}
.legend i {
  width: 14px;
  height: 3px;
  background: var(--blue);
  border-radius: var(--radius-sm);
}
.legend label {
  margin-left: 10px;
}
.jump:hover {
  color: var(--blue);
}
:deep([data-slot='select-trigger']) {
  border: 0;
  font-size: 12px;
}
.ranks {
  margin-top: 10px;
}
.ranks button {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  border: 0;
  background: none;
  width: 100%;
  padding: 10px 0;
  text-align: left;
  font-size: 13px;
}
.ranks svg {
  color: var(--sub);
}
.ranks span {
  max-width: calc(100% - 92px);
}
.ranks i {
  width: 100%;
  height: 5px;
  background: var(--soft);
  border-radius: 2px;
  overflow: hidden;
}
.ranks b {
  display: block;
  height: 100%;
  background: var(--blue);
  opacity: 0.82;
  transition: width 0.3s ease;
}
.ranks button:hover {
  color: var(--blue);
}
.ranks button:hover b {
  opacity: 1;
}
.plot-empty {
  margin: 22px 6px 0;
  min-height: 188px;
  display: grid;
  place-items: center;
  background: repeating-linear-gradient(to bottom, var(--color-border) 0 1px, transparent 1px 46px);
  color: var(--muted);
  font-size: 13px;
}
.plot-empty span {
  background: var(--surface);
  padding: 8px 14px;
}
.pie {
  min-height: 229px;
}
</style>
