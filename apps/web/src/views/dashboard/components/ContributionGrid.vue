<script setup lang="ts">
import { iso } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { useElementSize, useStorage } from '@vueuse/core';
import { addDays, parseISO, startOfWeek, subDays } from 'date-fns';
import { ArrowRight, ChevronDown, ChevronUp } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { revision, useApp } from '@/client';
import { Button, Input, SelectField } from '@/components/ui';
import { formatLineCount } from '@/utils/formatCount';
import { statisticsCache } from '@/views/dashboard/composables/statisticsCache';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';

const { analysis, today, enabled, summary, selectDate } = useStatistics();
const { filter } = useApp();
const calendar = ref<HTMLElement>();
const { width } = useElementSize(calendar);
const measure = useStorage('gp-contribution-metric', '提交次数', undefined, { writeDefaults: false });
const WEEKDAY_GUTTER = 22;
const RECENT_WEEKS = 53;
const showYear = ref(false);
const year = ref(+today.value.slice(0, 4));
const recent = computed(() => analysis && !showYear.value);
const showGrid = computed(() => !enabled.value || showYear.value || recent.value);
const firstDay = computed(() => iso(subDays(parseISO(filter.to || today.value), 364)));
const firstWeek = computed(() => startOfWeek(parseISO(firstDay.value), { weekStartsOn: 1 }));
const yearValid = computed(() => Number.isInteger(year.value) && year.value >= 1970 && year.value <= 9999);
const history = useQuery({
  queryKey: computed(() => ['heat', revision.value, { ...filter }, recent.value, recent.value ? null : year.value]),
  queryFn: () =>
    recent.value
      ? summary(firstDay.value, filter.to)
      : summary(`${year.value}-01-01`, `${year.value}-12-31`),
  enabled: computed(
    () =>
      enabled.value
      && (analysis || showYear.value)
      && (recent.value || yearValid.value),
  ),
  ...statisticsCache,
});
const heat = computed(() => {
  if (!recent.value && !yearValid.value)
    return [];
  const first = recent.value
    ? firstWeek.value
    : startOfWeek(new Date(year.value, 0, 1), { weekStartsOn: 1 });
  const result = history.error.value ? undefined : history.data.value;
  const dict = result?.daily || {};
  const byCount = measure.value === '提交次数';
  const max = Math.max(1, ...(byCount ? Object.values(result?.dailyMetrics ?? {}).map(m => m.count) : Object.values(dict)));

  return Array.from({ length: (recent.value ? RECENT_WEEKS : 54) * 7 }, (_, i) => {
    const d = iso(addDays(first, i));
    const details = result?.dailyMetrics?.[d] ?? (result?.status === '完整' && !dict[d] ? { count: 0, add: 0, del: 0, active: 0 } : undefined);
    const lines = !result || result.status === '不可用' ? undefined : dict[d] ?? (result.status === '完整' ? 0 : undefined);
    const n = byCount ? details?.count ?? (lines === 0 ? 0 : undefined) : lines;
    return {
      d,
      n,
      description: n === undefined ? '数据未知' : details ? `有效提交 ${details.count.toLocaleString()} 次 · ${formatLineCount(details.add, '+')} / ${formatLineCount(details.del, '−')} 行 · ${details.active} 个项目` : n.toLocaleString() + (byCount ? ' 次提交' : ' 行变更'),
      level: (recent.value ? d < firstDay.value || d > filter.to : !d.startsWith(`${year.value}`))
        ? -1
        : n
          ? Math.ceil(4 * Math.sqrt(n / max))
          : 0,
    };
  });
});
const panels = computed(() => {
  const all = heat.value;
  if (!all.length)
    return [];
  const middle = width.value >= 703 ? -1 : recent.value ? Math.floor(RECENT_WEEKS / 2) * 7 : all.findIndex(v => v.d === `${year.value}-07-01`);
  const ranges = middle > 0 ? [[0, middle], [middle, all.length]] : [[0, all.length]];
  const widest = Math.max(...ranges.map(([start, end]) => Math.ceil((end - start + start % 7) / 7)));
  const room = (width.value || 680) - WEEKDAY_GUTTER;
  return ranges.map(([start, end]) => {
    const cells = all.slice(start, end);
    const offset = start % 7;
    const columns = Math.ceil((cells.length + offset) / 7);
    const months: { column: number, label: string }[] = [];
    for (let column = 0; column < columns; column++) {
      const cell = cells[Math.max(0, column * 7 - offset)];
      const month = +cell.d.slice(5, 7);
      if (cell.level >= 0 && column <= columns - 3 && months.at(-1)?.label !== `${month}月`)
        months.push({ column, label: `${month}月` });
    }
    if (months.length > 1 && months[1].column - months[0].column < 3)
      months.shift();
    return { cells, start, columns, months, size: Math.max(1, Math.min(16, Math.floor((room - 3 * (widest - 1)) / widest))) };
  });
});
const focused = ref('');
const hovered = ref('');
const target = computed(
  () =>
    heat.value.find(v => v.level >= 0 && v.d === focused.value)
    ?? heat.value.find(v => v.level >= 0 && v.d === filter.to)
    ?? heat.value.find(v => v.level >= 0),
);
const active = computed(() => heat.value.find(v => v.d === hovered.value));
const hint = computed(() => {
  if (!recent.value && !yearValid.value)
    return '请输入 1970 至 9999 之间的年份';
  if (!enabled.value)
    return '等待项目数据';
  if (history.isFetching.value)
    return '加载中…';
  if (history.error.value)
    return '暂时无法读取贡献日历';
  const result = history.data.value;
  if (result?.status === '部分完整')
    return '空框日期数据未知，其余日期仅统计已覆盖的项目';
  if (result?.warnings.length)
    return result.warnings.join(' · ');
  if (!result || result.status === '不可用')
    return '贡献日历暂不可用';
  return Object.keys(result.daily).length ? '悬停或用方向键查看每日明细' : '所选时段暂无变更';
});
const readout = computed(() =>
  active.value && history.data.value && history.data.value.status !== '不可用'
    ? `${active.value.d} · ${active.value.description}`
    : hint.value,
);
function move(e: KeyboardEvent, index: number) {
  const offsets: Record<string, number> = {
    ArrowUp: -1,
    ArrowDown: 1,
    ArrowLeft: -7,
    ArrowRight: 7,
  };
  const delta = offsets[e.key];
  if (!delta)
    return;
  e.preventDefault();
  const btn = calendar.value?.querySelectorAll<HTMLButtonElement>('.heat button')[index + delta];
  btn?.focus();
}
</script>

<template>
  <section ref="calendar" class="calendar" :class="{ analysis }">
    <div class="toolbar">
      <h2>贡献日历</h2>
      <small v-if="recent">最近一年</small><SelectField v-model="measure" aria-label="日历着色指标" :options="['提交次数', '变更行数'].map(value => ({ value, label: value }))" />
      <small v-if="showGrid" class="readout" :title="readout">{{ readout }}</small>
      <div v-else class="grow" />
      <Input
        v-if="!recent"
        v-model.number="year"
        aria-label="年份"
        type="number"
        min="1970"
        max="9999"
        style="width: 90px"
      />
      <Button v-if="analysis && (enabled || showYear)" variant="link" :aria-expanded="showYear" @click="showYear = !showYear">
        {{ showYear ? '返回最近一年' : '按年份查看' }}<ChevronUp v-if="showYear" /><ChevronDown v-else />
      </Button>
      <Button
        v-if="!analysis"
        variant="ghost" uniform
        title="查看年度热力图"
        :aria-expanded="showYear"
        @click="showYear = !showYear"
      >
        <ChevronDown />
      </Button>
    </div>
    <div v-if="showGrid" class="board">
      <div v-for="panel in panels" :key="panel.start" class="heat-panel" :style="{ '--columns': `repeat(${panel.columns}, ${panel.size}px)`, '--rows': `repeat(7, ${panel.size}px)` }">
        <div class="months" aria-hidden="true">
          <span v-for="m in panel.months" :key="m.column" :style="{ gridColumn: m.column + 1 }">{{ m.label }}</span>
        </div>
        <div class="weekdays" aria-hidden="true">
          <span v-for="(day, row) in ['一', '三', '五']" :key="day" :style="{ gridRow: row * 2 + 1 }">{{ day }}</span>
        </div>
        <div class="heat" role="group" aria-label="每日变更，方向键移动，回车查看提交">
          <button
            v-for="(v, index) in panel.cells" :key="v.d" :style="index === 0 ? { gridRowStart: panel.start % 7 + 1 } : undefined"
            :aria-label="`${v.d} · ${v.description}`"
            :tabindex="target?.d === v.d ? 0 : -1"
            :class="v.level >= 0 && v.n === undefined ? 'unknown' : `level${v.level}`"
            :disabled="v.level < 0 || !enabled"
            :title="`${v.d} · ${v.description}`"
            @keydown="move($event, panel.start + index)"
            @focus="focused = hovered = v.d"
            @blur="hovered = ''"
            @mouseenter="hovered = v.d"
            @mouseleave="hovered = ''"
            @click="selectDate(v.d)"
          />
        </div>
      </div>
      <div class="legend" aria-hidden="true">
        少<i v-for="level in 5" :key="level" :class="`level${level - 1}`" />多
      </div>
    </div>
    <Button v-if="!analysis && !showYear && enabled" variant="link" @click="showYear = true">
      加载全年热力图 <ArrowRight />
    </Button>
  </section>
</template>

<style scoped>
.calendar.analysis {
  margin-top: 10px;
  padding-top: 12px;
}
.analysis .toolbar small {
  color: var(--sub);
  font-size: 12px;
}
.toolbar {
  flex-wrap: wrap;
}
.toolbar .readout {
  flex: 1 1 160px;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12px;
  line-height: 20px;
  color: var(--sub);
  font-variant-numeric: tabular-nums;
}
.toolbar :deep([data-slot='select-trigger']) {
  height: 26px;
  font-size: 12px;
  border: 0;
}
.analysis button.link {
  font-size: 12px;
  gap: 5px;
  padding-inline: 4px;
}
.calendar button[aria-expanded='true'] svg {
  transform: rotate(180deg);
}
.calendar button svg {
  transition: transform 0.18s var(--ease-out);
}
.calendar {
  margin-top: 16px;
  padding-top: 22px;
  border-top: var(--hairline) solid var(--color-border);
}
.heat button:not(:disabled):hover {
  outline: 2px solid var(--blue);
  outline-offset: 1px;
  transform: translateY(-1px);
}

.board {
  display: grid;
  justify-content: safe center;
  gap: 12px;
  margin: 14px 0 4px;
  overflow-x: auto;
}
.heat-panel {
  display: grid;
  grid-template-columns: auto auto;
  justify-content: start;
  grid-template-areas:
    '. months'
    'weekdays heat';
  column-gap: 6px;
  row-gap: 4px;
}
.months,
.weekdays {
  display: grid;
  gap: 3px;
  font-size: 11px;
  line-height: 1;
  color: var(--sub);
  white-space: nowrap;
}
.months {
  grid-area: months;
  grid-template-columns: var(--columns);
}
.weekdays {
  grid-area: weekdays;
  grid-template-rows: var(--rows);
  width: 16px;
  align-items: center;
}
.heat {
  grid-area: heat;
  display: grid;
  grid-auto-flow: column;
  grid-template-columns: var(--columns);
  grid-template-rows: var(--rows);
  gap: 3px;
}
.legend {
  display: flex;
  align-items: center;
  justify-self: end;
  gap: 3px;
  font-size: 11px;
  color: var(--sub);
}
.legend i {
  width: 10px;
  height: 10px;
  border-radius: 2px;
  background: var(--color-chart-empty);
}
.legend i:first-child {
  margin-left: 3px;
}
.legend i:last-child {
  margin-right: 3px;
}
.heat button {
  border: 0;
  width: 100%;
  min-width: 0;
  height: auto;
  aspect-ratio: 1;
  min-height: 0;
  border-radius: 3px;
  background: var(--color-chart-empty);
  padding: 0;
  opacity: 1;
}
.heat .level-1 {
  visibility: hidden;
}
.heat .unknown {
  background: transparent;
  box-shadow: inset 0 0 0 1px var(--edge);
}
:is(.heat, .legend) .level1 {
  background: var(--color-chart-seq-1);
}
:is(.heat, .legend) .level2 {
  background: var(--color-chart-seq-2);
}
:is(.heat, .legend) .level3 {
  background: var(--color-chart-seq-3);
}
:is(.heat, .legend) .level4 {
  background: var(--color-chart-seq-4);
}
</style>
