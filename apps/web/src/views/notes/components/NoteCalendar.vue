<script setup lang="ts">
import { iso } from '@gitpulse/shared';
import { addDays, addMonths, format, getWeeksInMonth, parseISO, startOfWeek } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-vue-next';
import { computed, nextTick, ref } from 'vue';
import { useApp } from '@/client';
import { Button } from '@/components/ui';

const props = defineProps<{ today: () => string }>();
const emit = defineEmits<{ choose: [] }>();
const { state } = useApp();
const date = defineModel<string>({ required: true });
const calendar = ref<HTMLElement>();
const currentDay = computed(props.today);

const month = computed(() => date.value.slice(0, 7));
const first = computed(() => parseISO(`${month.value}-01`));
const grid = computed(() => {
  const begin = startOfWeek(first.value, { weekStartsOn: 1 });
  const weeks = getWeeksInMonth(first.value, { weekStartsOn: 1 });
  return Array.from({ length: weeks * 7 }, (_, i) => iso(addDays(begin, i)));
});
const counts = computed(() => {
  const days = new Map<string, number>();
  for (const note of state.notes)
    days.set(note.date, (days.get(note.date) ?? 0) + 1);
  return days;
});
const summary = computed(() => {
  const days = new Set<string>();
  const categories = new Map<string, number>();
  let total = 0;
  for (const note of state.notes) {
    if (!note.date.startsWith(month.value))
      continue;
    days.add(note.date);
    total++;
    const category = note.category.trim() || '未分类';
    categories.set(category, (categories.get(category) || 0) + 1);
  }
  return { days: days.size, total, categories: [...categories].sort((a, b) => b[1] - a[1]) };
});
function select(day: string) {
  date.value = day;
  emit('choose');
}
function changeMonth(delta: number) {
  date.value = iso(addMonths(parseISO(date.value), delta));
}
const offsets: Record<string, number> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
  ArrowDown: 7,
};
async function navigate(event: KeyboardEvent, day: string) {
  if (event.altKey || event.ctrlKey || event.metaKey)
    return;
  const offset = offsets[event.key];
  if (!offset && event.key !== 'PageUp' && event.key !== 'PageDown')
    return;
  event.preventDefault();
  if (offset)
    select(iso(addDays(parseISO(day), offset)));
  else
    changeMonth(event.key === 'PageUp' ? -1 : 1);
  await nextTick();
  calendar.value?.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
}
</script>

<template>
  <section class="calendar" aria-label="月历">
    <div class="toolbar">
      <h2 class="grow" aria-live="polite">
        {{ format(first, 'yyyy 年 M 月') }}
      </h2>
      <Button variant="ghost" uniform aria-label="上个月" @click="changeMonth(-1)">
        <ChevronLeft />
      </Button>
      <Button variant="link" @click="select(today())">
        今天
      </Button>
      <Button variant="ghost" uniform aria-label="下个月" @click="changeMonth(1)">
        <ChevronRight />
      </Button>
    </div>
    <div ref="calendar" class="month" role="group" aria-label="选择日期，方向键切换日期，PageUp 和 PageDown 切换月份">
      <span v-for="d in '一二三四五六日'" :key="d">{{ d }}</span>
      <button
        v-for="d in grid"
        :key="d"
        :title="`${d}，${counts.get(d) || 0} 条记录`"
        :aria-label="`${d}，${counts.get(d) || 0} 条记录`"
        :aria-pressed="date === d"
        :aria-current="d === currentDay ? 'date' : undefined"
        :class="{ other: !d.startsWith(month) }"
        :tabindex="date === d ? 0 : -1"
        @keydown="navigate($event, d)"
        @click="select(d)"
      >
        {{ Number(d.slice(-2)) }}<i v-if="counts.has(d)" />
      </button>
    </div>
    <div class="selected" role="status">
      <time :datetime="date">{{ format(parseISO(date), 'M 月 d 日') }}</time>
      <span>{{ counts.get(date) ? `${counts.get(date)} 条记录` : '暂无记录' }}</span>
    </div>
    <section class="summary">
      <h2>月度概览</h2>
      <div class="totals">
        <span>工作记录 <b>{{ summary.total }}</b></span>
        <span>记录天数 <b>{{ summary.days }}</b></span>
      </div>
      <ul v-if="summary.categories.length" aria-label="分类分布">
        <li v-for="[label, count] in summary.categories" :key="label">
          <span class="ellipsis" :title="label">{{ label }}</span>
          <span class="track"><i :style="{ width: `${count / summary.total * 100}%` }" /></span>
          <span>{{ count }} 条</span>
        </li>
      </ul>
    </section>
  </section>
</template>

<style scoped>
.calendar {
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.toolbar {
  gap: 2px;
}
h2 {
  font-size: 14px;
  font-weight: 600;
}
.month {
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 3px;
  text-align: center;
  margin: 12px 0;
}
.month span {
  padding: 6px 0;
  font-size: 12px;
  color: var(--sub);
}
.month button {
  position: relative;
  padding: 0;
  min-height: 32px;
  height: 34px;
  background: transparent;
  border: 0;
  font-weight: 400;
}
.month button.other {
  color: var(--sub);
  font-size: 12px;
}
.month button:not(:disabled):hover {
  background: var(--soft);
}
.month [aria-current='date']:not([aria-pressed='true']) {
  color: var(--blue);
  box-shadow: inset 0 0 0 1px var(--blue);
}
.month button[aria-pressed='true'],
.month button[aria-pressed='true']:not(:disabled):hover {
  font-weight: 600;
  color: white;
  background: var(--brand);
}
.month i {
  position: absolute;
  bottom: 3px;
  width: 4px;
  height: 4px;
  background: var(--blue);
  border-radius: 50%;
}
.month [aria-pressed='true'] i {
  background: currentColor;
}
.selected,
.totals,
li {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  color: var(--sub);
  font-size: 12px;
}
.summary {
  border-top: var(--hairline) solid var(--color-border);
  margin-top: 18px;
  padding-top: 18px;
}
.totals {
  flex-wrap: wrap;
  margin-top: 10px;
}
.totals b {
  margin-left: 5px;
  font-size: 16px;
  color: var(--ink);
  font-weight: 600;
}
ul {
  padding: 0;
  margin-top: 16px;
  display: grid;
  gap: 10px;
}
li {
  display: grid;
  grid-template-columns: minmax(0, 36%) minmax(0, 1fr) max-content;
}
li span:first-child {
  color: var(--ink);
  font-size: 13px;
}
.track {
  height: 4px;
  background: var(--soft);
  border-radius: 3px;
}
.track i {
  display: block;
  height: 100%;
  background: var(--blue);
  border-radius: inherit;
}
html[data-density='compact'] .month button {
  height: 29px;
  min-height: 29px;
}
@media (prefers-reduced-motion: no-preference) {
  .track i {
    transition: width 0.3s var(--ease-out);
  }
}
</style>
