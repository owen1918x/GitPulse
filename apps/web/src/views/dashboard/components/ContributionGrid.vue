<script setup lang="ts">
import { iso } from '@gitpulse/shared';
import { useQuery } from '@tanstack/vue-query';
import { addDays, parseISO, startOfWeek, subWeeks } from 'date-fns';
import { ArrowRight, ChevronDown } from 'lucide-vue-next';
import { computed, ref } from 'vue';
import { revision, useApp } from '@/client';
import { Button, Input } from '@/components/ui';
import { statisticsCache } from '@/views/dashboard/composables/statisticsCache';
import { useStatistics } from '@/views/dashboard/composables/useStatistics';

const { analysis, today, enabled, summary, selectDate } = useStatistics();
const { filter } = useApp();
const showYear = ref(false);
const year = ref(+today.value.slice(0, 4));
const recent = computed(() => analysis && !showYear.value);
const firstWeek = computed(() =>
  subWeeks(startOfWeek(parseISO(filter.to || today.value), { weekStartsOn: 1 }), 25),
);
const history = useQuery({
  queryKey: computed(() => ['heat', revision.value, { ...filter }, recent.value, year.value]),
  queryFn: () =>
    recent.value
      ? summary(iso(firstWeek.value), filter.to)
      : summary(`${year.value}-01-01`, `${year.value}-12-31`),
  enabled: computed(
    () =>
      enabled.value
      && (analysis || showYear.value)
      && Number.isInteger(year.value)
      && year.value >= 1970
      && year.value <= 9999,
  ),
  ...statisticsCache,
});
const heat = computed(() => {
  if (!Number.isInteger(year.value) || year.value < 1970 || year.value > 9999)
    return [];
  const first = recent.value
    ? firstWeek.value
    : startOfWeek(new Date(year.value, 0, 1), { weekStartsOn: 1 });
  const dict = history.data.value?.daily || {};
  const max = Math.max(1, ...Object.values(dict));
  return Array.from({ length: (recent.value ? 26 : 54) * 7 }, (_, i) => {
    const d = iso(addDays(first, i));
    const n = dict[d] || 0;
    return {
      d,
      n,
      level: (recent.value ? d > filter.to : !d.startsWith(`${year.value}`))
        ? -1
        : n
          ? Math.ceil(4 * Math.sqrt(n / max))
          : 0,
    };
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
  const grid = (e.currentTarget as HTMLElement).parentElement;
  const btn = grid?.children[index + delta] as HTMLButtonElement | undefined;
  btn?.focus();
}
</script>

<template>
  <section class="calendar">
    <div class="toolbar">
      <h2>贡献日历</h2>
      <small>{{ recent ? '近 26 周 · ' : '' }}每日总变更行数</small>
      <div class="grow" />
      <Input
        v-if="!recent"
        v-model.number="year"
        aria-label="年份"
        type="number"
        min="1970"
        max="9999"
        style="width: 90px"
      /><Button
        variant="ghost"
        title="查看年度热力图"
        :aria-expanded="showYear"
        @click="showYear = !showYear"
      >
        <ChevronDown />
      </Button>
    </div>
    <div v-if="!enabled || showYear || recent" class="scroll">
      <div class="heat" :class="{ recent }">
        <button
          v-for="(v, index) in heat"
          :key="v.d"
          :tabindex="target?.d === v.d ? 0 : -1"
          :class="`level${v.level}`"
          :disabled="v.level < 0 || !enabled"
          :title="`${v.d} · ${
            history.data.value && history.data.value.status !== '不可用'
              ? `${v.n} 行`
              : '数据未就绪'
          }`"
          @keydown="move($event, index)"
          @focus="focused = hovered = v.d"
          @blur="hovered = ''"
          @mouseenter="hovered = v.d"
          @mouseleave="hovered = ''"
          @click="selectDate(v.d)"
        />
      </div>
      <small v-if="active && history.data.value && history.data.value.status !== '不可用'">{{ active.d }} · {{ active.n.toLocaleString() }} 行变更</small>
      <small v-else>{{
        history.isFetching.value
          ? '加载中…'
          : history.data.value?.warnings.join(' · ')
            || (!enabled ? '等待项目数据' : '颜色越深，变更行数越多')
      }}</small>
    </div>
    <Button v-if="!showYear && enabled" variant="link" @click="showYear = true">
      加载全年热力图 <ArrowRight />
    </Button>
  </section>
</template>

<style scoped>
.calendar button[aria-expanded='true'] svg {
  transform: rotate(180deg);
}
.calendar button svg {
  transition: transform 0.18s var(--ease-out);
}
.calendar {
  margin-top: 16px;
  padding-top: 22px;
  border-top: 1px solid var(--line);
}
.heat.recent {
  min-width: 340px;
  gap: 4px;
}
.heat.recent button {
  aspect-ratio: auto;
  height: 17px;
}
.heat button:not(:disabled):hover {
  outline: 2px solid var(--blue);
  outline-offset: 1px;
  transform: translateY(-1px);
}

.heat {
  display: grid;
  grid-template-rows: repeat(7, 1fr);
  grid-auto-flow: column;
  gap: 3px;
  min-width: 640px;
  margin: 15px 0 7px;
}
.heat button {
  border: 0;
  aspect-ratio: 1;
  min-height: 0;
  border-radius: 3px;
  background: var(--hover);
  padding: 0;
  opacity: 1;
}
.heat .level-1 {
  visibility: hidden;
}
.heat .level1 {
  background: color-mix(in srgb, var(--blue) 20%, var(--soft));
}
.heat .level2 {
  background: color-mix(in srgb, var(--blue) 40%, var(--soft));
}
.heat .level3 {
  background: color-mix(in srgb, var(--blue) 65%, var(--soft));
}
.heat .level4 {
  background: var(--blue);
}
</style>
