<script setup lang="ts">
import { iso } from '@gitpulse/shared';
import { addDays, addMonths, format, parseISO, startOfMonth, startOfWeek } from 'date-fns';
import { ChevronLeft, ChevronRight } from 'lucide-vue-next';
import { computed } from 'vue';
import { useApp } from '@/client';
import { Button } from '@/components/ui';

defineProps<{ today: () => string }>();
defineEmits<{ choose: [] }>();
const { state } = useApp();
const date = defineModel<string>({ required: true });
const counts = computed(() => {
  const days = new Map<string, number>();
  for (const note of state.notes) days.set(note.date, (days.get(note.date) ?? 0) + 1);
  return days;
});
const monthNotes = computed(() =>
  state.notes.filter(item => item.date.slice(0, 7) === date.value.slice(0, 7)),
);
const active = computed(() => new Set(monthNotes.value.map(n => n.date)).size);
const categories = computed(() => {
  const grouped = new Map<string, number>();
  for (const note of monthNotes.value)
    grouped.set(note.category, (grouped.get(note.category) || 0) + 1);
  return [...grouped.entries()].sort((a, b) => b[1] - a[1]);
});
const first = computed(() => startOfMonth(parseISO(date.value)));
const grid = computed(() => {
  const begin = startOfWeek(first.value, { weekStartsOn: 1 });
  return Array.from({ length: 42 }, (_, i) => iso(addDays(begin, i)));
});
</script>

<template>
  <section class="calendar">
    <div class="toolbar">
      <strong>{{ format(first, 'yyyy 年 M 月') }}</strong>
      <div class="grow" />
      <Button variant="ghost" aria-label="上个月" @click="date = iso(addMonths(first, -1))">
        <ChevronLeft :size="14" />
      </Button>
      <Button
        variant="link"
        @click="
          date = today();
          $emit('choose');
        "
      >
        今天
      </Button>
      <Button variant="ghost" aria-label="下个月" @click="date = iso(addMonths(first, 1))">
        <ChevronRight :size="14" />
      </Button>
    </div>
    <div :key="date.slice(0, 7)" class="month">
      <span v-for="d in '一二三四五六日'" :key="d">{{ d }}</span>
      <button
        v-for="d in grid"
        :key="d"
        :title="d"
        :aria-label="`${d}，${counts.get(d) || 0} 条记录`"
        :aria-pressed="date === d"
        :aria-current="d === today() ? 'date' : undefined"
        :class="{ other: d.slice(0, 7) !== date.slice(0, 7), current: d === date }"
        @click="
          date = d;
          $emit('choose');
        "
      >
        {{ +d.slice(-2) }}<i v-if="counts.get(d)" />
      </button>
    </div>
    <hr>
    <h2>月度概览</h2>
    <div class="totals">
      <div>
        <small>工作记录</small><b>{{ monthNotes.length }}</b>
      </div>
      <div>
        <small>记录天数</small><b>{{ active }}</b>
      </div>
    </div>
    <template v-if="categories.length">
      <h2>分类分布</h2>
      <div v-for="[label, count] in categories" :key="label" class="category">
        <div class="toolbar">
          <span class="grow ellipsis" :title="label">{{ label }}</span>{{ count }} 条
        </div>
        <div class="track">
          <div :style="{ width: `${(count / monthNotes.length) * 100}%` }" />
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped>
.calendar {
  font-size: 13px;
}
.calendar > .toolbar {
  gap: 2px;
}
.calendar > .toolbar strong {
  font-size: 14px;
}
hr {
  margin: 22px 0;
  border-color: var(--line);
}
.totals {
  display: grid;
  grid-template-columns: 1fr 1fr;
  margin: 18px 0 23px;
}
.totals div + div {
  border-left: 1px solid var(--line);
  padding-left: 20px;
}
.totals b {
  font-size: 24px;
  display: block;
}
.category {
  margin-top: 15px;
  color: var(--sub);
}
.track {
  height: 5px;
  border-radius: 8px;
  background: var(--soft);
  overflow: hidden;
  margin-top: 7px;
}
.track div {
  background: var(--blue);
  height: 100%;
  border-radius: 8px;
  transition: width 0.34s var(--ease-out);
}
.month {
  display: grid;
  grid-template-columns: repeat(7, 1fr);
  gap: 3px;
  text-align: center;
  margin-top: 18px;
}
.month span {
  padding: 10px 0;
  color: var(--muted);
}
.month button {
  display: flex;
  flex-direction: column;
  gap: 1px;
  padding: 5px 0;
  height: 35px;
  background: transparent;
  min-height: 30px;
  position: relative;
  box-shadow: none;
  border-color: transparent;
}
.month button:hover {
  background: var(--soft);
}
.month .other {
  opacity: 0.45;
}
.month button.current,
.month button.current:not(:disabled):hover {
  background: #5451d4;
  color: white;
}
.month i {
  position: absolute;
  bottom: 3px;
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: var(--blue);
}
.month .current i {
  background: currentColor;
}
.month [aria-current='date']:not(.current) {
  color: var(--blue);
  background: var(--accent);
}
@media (prefers-reduced-motion: no-preference) {
  .month {
    animation: month-in 0.18s ease-out;
  }
  @keyframes month-in {
    from {
      opacity: 0.5;
      transform: translateY(3px);
    }
  }
}
</style>
