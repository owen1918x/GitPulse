<script setup lang="ts">
import { ArrowDown, ArrowUp, ChartColumn, List } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import Chart from '@/components/charts/Chart.vue';
import { Button, SelectField } from '@/components/ui';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { formatCount as fmt, formatLineCount } from '@/utils/formatCount';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';
import { sumDates } from '../../dashboard/composables/buckets';

const { known, stats, graph, pick, key, showDetail, selectProject, selectDate, name, projects, isFetching } = useStatistics();

const columns = ['有效提交', '新增', '删除', '净增', '总变更', '文件数', '文件变更次数'];
const sortIndex = ref(4);
const descending = ref(true);
function sort(index: number) {
  descending.value = index !== sortIndex.value || !descending.value;
  sortIndex.value = index;
}
const rows = computed(() => Object.entries(stats.value.projects).map(([id, m]) => ({
  id,
  values: [m.count, m.add, m.del, m.add - m.del, m.add + m.del, m.files, m.touches],
})).sort((a, b) => (a.values[sortIndex.value] - b.values[sortIndex.value]) * (descending.value ? -1 : 1)));

const units = {
  人员贡献: '变更行数',
  提交类型: '提交次数',
  星期分布: '提交次数',
  提交时段: '提交次数',
  文件类型: '文件变更次数',
  编程语言: '变更行数',
  高频文件: '文件变更次数',
};
const view = ref<keyof typeof units>('人员贡献');
const weekdays = '一二三四五六日';
const breakdown = computed(() =>
  Object.entries(stats.value.dimensions[view.value] || {})
    .sort(([a, x], [b, y]) => {
      if (view.value === '提交时段')
        return Number.parseInt(a) - Number.parseInt(b);
      if (view.value === '星期分布')
        return weekdays.indexOf(a) - weekdays.indexOf(b);
      return y - x;
    }),
);
const peak = computed(() => breakdown.value.reduce((max, [, value]) => Math.max(max, value), 1));
function drill(s: string) {
  showDetail({ title: `${view.value} · ${s}`, dimension: view.value, match: s });
}

const showDays = ref(false);
const daily = computed(() => graph.value.map(({ key, end, label, dates }) => ({
  key,
  end,
  label,
  add: sumDates(dates, stats.value.dimensions['新增行数']),
  del: sumDates(dates, stats.value.dimensions['删除行数']),
})));
const paired = computed(() =>
  daily.value.flatMap(({ key, end, label, add, del }) => [
    { key, end, label, series: '新增行数', value: add },
    { key, end, label, series: '删除行数', value: -del },
  ]),
);
const unavailable = computed(() => isFetching.value ? '正在读取统计…' : '当前范围无可用统计');
</script>

<template>
  <section v-if="known" class="project-table">
    <div class="toolbar">
      <h2>项目明细</h2>
      <small class="muted">{{ rows.length }} 个项目</small>
    </div>
    <Table v-if="rows.length" aria-label="项目明细">
      <TableHeader>
        <TableRow>
          <TableHead>项目</TableHead>
          <TableHead
            v-for="(title, i) in columns"
            :key="title"
            :aria-sort="sortIndex === i ? descending ? 'descending' : 'ascending' : undefined"
          >
            <button @click="sort(i)">
              {{ title }}
              <component :is="descending ? ArrowDown : ArrowUp" class="sort-icon" :class="{ inactive: sortIndex !== i }" :size="12" />
            </button>
          </TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        <TableRow v-for="{ id, values } in rows" :key="id">
          <TableCell>
            <Button variant="link" :title="projects.get(id)?.path" @click="selectProject(id)">
              <i :style="{ background: projects.get(id)?.color }" />
              <span class="ellipsis">{{ name(id) }}</span>
            </Button>
          </TableCell>
          <TableCell v-for="(value, i) in values" :key="columns[i]" :class="{ add: i === 1, del: i === 2 }">
            {{ formatLineCount(value, i === 1 ? '+' : i === 2 ? '−' : '') }}
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
    <p v-else class="muted">
      当前筛选范围暂无项目
    </p>
  </section>
  <section class="breakdowns">
    <div>
      <div class="toolbar">
        <h2 class="grow">
          分布分析
        </h2>
        <SelectField v-model="view" aria-label="分析维度" :options="Object.keys(units)" />
      </div>
      <template v-if="breakdown.length">
        <div class="caption muted">
          <span>{{ view }}</span><span>{{ units[view] }}</span>
        </div>
        <div :key="view" class="ranking">
          <button
            v-for="[label, value] in breakdown"
            :key="label"
            :aria-pressed="pick === view && key === label"
            :title="label"
            @click="drill(label)"
          >
            <span class="ellipsis">{{ view === '星期分布' ? '周' : '' }}{{ label }}</span>
            <span class="track"><i :style="{ width: `${100 * value / peak}%` }" /></span>
            <span>{{ fmt(value) }}</span>
          </button>
        </div>
      </template>
      <p v-else class="muted">
        {{ known ? '当前范围暂无分布数据' : unavailable }}
      </p>
    </div>
    <div>
      <div class="toolbar">
        <h2 class="grow">
          新增与删除
        </h2>
        <SelectionRail v-if="daily.length" class="segment" aria-label="增删展示方式">
          <button aria-label="增删图表" :aria-pressed="!showDays" @click="showDays = false">
            <ChartColumn />
          </button>
          <button aria-label="逐日增删明细" :aria-pressed="showDays" @click="showDays = true">
            <List />
          </button>
        </SelectionRail>
      </div>
      <p v-if="!daily.length" class="muted">
        {{ known ? '当前范围暂无行变更' : unavailable }}
      </p>
      <Chart v-else-if="!showDays" :data="paired" type="pair" @select="selectDate" />
      <template v-else>
        <div class="caption muted dates">
          <span>日期</span><span>新增</span><span>删除</span>
        </div>
        <div class="ranking">
          <button v-for="d in daily" :key="d.key" class="dates" @click="selectDate(d.key, d.end)">
            <span>{{ d.label }}</span><span class="add">{{ formatLineCount(d.add, '+') }}</span><span class="del">{{ formatLineCount(d.del, '−') }}</span>
          </button>
        </div>
      </template>
    </div>
  </section>
</template>

<style scoped>
.project-table,
.breakdowns {
  min-width: 0;
  font-variant-numeric: tabular-nums;
}
.toolbar {
  min-height: 32px;
  margin-bottom: 8px;
}
.project-table :deep([data-slot='table-container']) {
  max-height: 330px;
}
.project-table :deep(:is(th, td)) {
  padding: 2px 8px;
  height: 38px;
  white-space: nowrap;
  text-align: right;
  font-size: 13px;
}
:global(:root[data-density='compact'] .project-table :is(th, td)) {
  height: 34px;
  padding-block: 1px;
}
.project-table :deep(th) {
  position: sticky;
  top: 0;
  background: var(--side);
  font-size: 12px;
  z-index: 1;
}
.project-table :deep(:is(th, td):first-child) {
  text-align: left;
}
.ranking button,
.project-table button {
  background: transparent;
  border: 0;
  outline-offset: -2px;
  font: inherit;
}
.sort-icon {
  width: 12px;
  height: 12px;
}
.sort-icon.inactive {
  visibility: hidden;
}
.project-table button {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-height: 30px;
  padding: 0;
  max-width: 185px;
  color: inherit;
}
.project-table button:hover,
.project-table :deep([aria-sort]) {
  color: var(--blue);
}
.project-table i {
  flex: none;
  width: 7px;
  height: 7px;
  border-radius: 2px;
  margin-right: 4px;
}
.add {
  color: var(--green);
}
.del {
  color: var(--red);
}
.breakdowns {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 24px;
  padding-block: 18px;
  border-block: var(--hairline) solid var(--color-border);
}
.breakdowns > div {
  min-width: 0;
}
.breakdowns p,
.project-table p {
  padding-block: 20px;
  font-size: 13px;
  text-align: center;
}
.caption {
  display: flex;
  justify-content: space-between;
  padding: 4px 8px;
  font-size: 12px;
}
.ranking {
  overflow: auto;
  max-height: 192px;
}
.ranking button,
.dates {
  display: grid;
  grid-template-columns: minmax(0, 40%) 1fr minmax(6ch, 22%);
  gap: 12px;
  align-items: center;
  text-align: right;
}
.ranking button {
  width: 100%;
  padding: 0 8px;
  height: 32px;
  border-radius: var(--radius-sm);
  font-size: 13px;
}
.ranking button:hover {
  background: var(--hover);
}
.ranking button[aria-pressed='true'] {
  background: var(--accent);
}
.ranking span:first-child,
.dates span:first-child {
  text-align: left;
}
.track {
  height: 5px;
  border-radius: 2px;
  background: var(--color-border);
}
.track i {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: var(--blue);
}
.ranking button.dates,
.dates {
  grid-template-columns: 11ch 1fr 1fr;
}
@container (max-width: 660px) {
  .breakdowns {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
