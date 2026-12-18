<script setup lang="ts">
import { ArrowRight, Box, ChartColumn, ChartSpline } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { useApp } from '@/client';
import Chart from '@/components/charts/Chart.vue';
import { Checkbox, SelectField } from '@/components/ui';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import { formatCount as fmt } from '@/utils/formatCount';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';
import ContributionGrid from './ContributionGrid.vue';

const {
  analysis,
  days,
  prior,
  distribution,
  graph,
  stats,
  scroll,
  selectDate,
} = useStatistics();

const { state, filter } = useApp();
const bars = ref(analysis);
const compare = ref(true);
const multi = ref(false);
const byProject = computed(() =>
  distribution.value.flatMap(({ key: series, id }) =>
    graph.value.map(({ key }) => ({
      series,
      key,
      value: stats.value.dimensions[`project:${id}`]?.[key] || 0,
    })),
  ),
);
</script>

<template>
  <section class="split">
    <div>
      <div class="toolbar">
        <h2 class="grow">
          {{ analysis ? '每日代码变更' : '代码变更趋势' }}
        </h2>
        <label v-if="analysis"><Checkbox v-model="multi" />分项目</label>
        <SelectField
          v-if="!analysis"
          v-model="days"
          aria-label="趋势区间"
          :options="[7, 14, 30, 90].map(value => ({ label: `近 ${value} 天`, value }))"
        />
        <SelectionRail v-if="!multi" class="segment" aria-label="图表类型">
          <button aria-label="折线图" :aria-pressed="!bars" @click="bars = false">
            <ChartSpline />
          </button><button aria-label="柱状图" :aria-pressed="bars" @click="bars = true">
            <ChartColumn />
          </button>
        </SelectionRail>
      </div>
      <div v-if="!multi" class="legend">
        <i />变更行数<label><Checkbox v-model="compare" />上一周期</label>
      </div>
      <Chart
        v-if="multi && byProject.length"
        type="multi"
        :data="byProject"
        @select="selectDate"
      /><Chart
        v-else-if="graph.length"
        :data="graph"
        :prior="compare ? prior : undefined"
        :type="bars ? 'bar' : 'line'"
        @select="selectDate"
      />
      <div v-else class="plot-empty">
        <span>{{ state.projects.length ? '暂无可展示的变更' : '添加项目后查看变更趋势' }}</span>
      </div>
      <ContributionGrid v-if="analysis" />
    </div>
    <div v-if="!analysis">
      <div class="toolbar">
        <h2 class="grow">
          项目贡献
        </h2>
        <router-link class="jump" to="/analytics">查看分析<ArrowRight :size="14" /></router-link>
      </div>
      <div v-if="distribution.length" class="ranks">
        <button
          v-for="p in distribution.slice(0, 5)"
          :key="p.id"
          @click="
            filter.ids = [p.id];
            scroll();
          "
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
  border-radius: 5px;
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
  background: repeating-linear-gradient(to bottom, var(--line) 0 1px, transparent 1px 46px);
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
