<script setup lang="ts">
import type { Row } from '@gitpulse/shared';
import { ChevronDown, GitCommitHorizontal } from 'lucide-vue-next';
import { computed, ref, watch } from 'vue';
import { useApp } from '@/client';
import { formatLineCount } from '@/utils/formatCount';
import { useStatistics } from '../composables/useStatistics';

defineEmits<{ inspect: [row: Row] }>();
const { filter } = useApp();
const { stats, name, clock, projects } = useStatistics();
const selected = ref<Row>();
const folded = ref(new Set<string>());
const groups = computed(() => {
  const periods = new Map<string, { row: Row, time: string }[]>();
  for (const row of stats.value.rows) {
    const time = clock.value.format(row.ts * 1000);
    const key
      = (filter.from === filter.to ? '' : `${row.date} `) + (time < '12:00' ? '上午' : '下午');
    const entries = periods.get(key) ?? [];
    entries.push({ row, time });
    periods.set(key, entries);
  }
  return periods;
});
watch(
  () => stats.value.rows,
  (rows) => {
    folded.value.clear();
    selected.value = rows[0];
  },
  { immediate: true },
);
function navigate(e: KeyboardEvent) {
  const actions = ['ArrowUp', 'ArrowDown', 'Home', 'End'];
  if (!actions.includes(e.key))
    return;
  const buttons = Array.from(
    (e.currentTarget as HTMLElement).querySelectorAll<HTMLButtonElement>('.entry'),
  );
  const index = buttons.indexOf(e.target as HTMLButtonElement);
  if (index < 0)
    return;
  e.preventDefault();
  const next = [index - 1, index + 1, 0, buttons.length - 1][actions.indexOf(e.key)];
  buttons[next]?.focus();
}
</script>

<template>
  <div class="activity" @keydown="navigate">
    <template v-for="[period, entries] in groups" :key="period">
      <button
        class="period"
        :aria-expanded="!folded.has(period)"
        @click="folded.has(period) ? folded.delete(period) : folded.add(period)"
      >
        <ChevronDown />{{ period }}<small>{{ entries.length }}</small>
      </button>
      <template v-if="!folded.has(period)">
        <div
          v-for="{ row, time } in entries"
          :key="row.pid + row.hash"
          class="line"
          :class="{ selected: selected === row }"
        >
          <button
            class="entry"
            :title="
              [row.subject, row.person, row.reason, '双击或按 Enter 查看提交详情']
                .filter(Boolean)
                .join(' · ')
            "
            :aria-pressed="selected === row"
            @focus="selected = row"
            @click="selected = row"
            @dblclick="$emit('inspect', row)"
            @keydown.enter.prevent="$emit('inspect', row)"
          >
            <time>{{ time }}</time><GitCommitHorizontal /><span class="ellipsis">{{
              row.subject
            }}</span>
          </button>
          <RouterLink
            class="project"
            :to="{ path: '/projects', query: { id: row.pid } }"
            :title="name(row.pid)"
          ><i :style="{ background: projects.get(row.pid)?.color }" /><span class="ellipsis">{{
            name(row.pid)
          }}</span></RouterLink>
          <button
            class="detail"
            :aria-label="`查看提交详情 ${row.hash}`"
            @click="
              selected = row;
              $emit('inspect', row);
            "
          >
            <span class="hash">{{ row.hash.slice(0, 7) }}</span>
            <span v-if="row.reason" class="reason ellipsis" :title="row.reason">{{
              row.reason
            }}</span>
            <template v-else>
              <span class="added" :title="String(row.add)">{{ formatLineCount(row.add, '+') }}</span><span class="removed" :title="String(row.del)">{{ formatLineCount(row.del, '−') }}</span>
            </template>
          </button>
        </div>
      </template>
    </template>
  </div>
</template>

<style scoped>
.activity {
  container-type: inline-size;
  border-bottom: var(--hairline) solid var(--color-border);
}
.activity button {
  min-height: 0;
  border: none;
  background: transparent;
  box-shadow: none;
  border-radius: 0;
  padding: 0;
  justify-content: flex-start;
  font-weight: 400;
}
.activity .line button:hover {
  background: transparent;
}
.activity .line button:active {
  transform: none;
}
.activity button:focus-visible {
  outline-offset: -2px;
}
.activity .period {
  width: 100%;
  height: 31px;
  background: var(--side);
  color: var(--sub);
  padding-inline: 16px;
  gap: 9px;
}
.period svg {
  width: 14px;
  transition: transform 0.15s;
}
.period[aria-expanded='false'] svg {
  transform: rotate(-90deg);
}
.line {
  --hash: 76px;
  --num: 46px;
  display: grid;
  grid-template-columns: minmax(0, 1fr) clamp(108px, 19cqw, 174px) auto;
  align-items: stretch;
  height: 36px;
  padding-inline: 16px;
  border-top: var(--hairline) solid var(--color-border-subtle);
  transition: background 0.12s;
}
html[data-density='compact'] .activity .line {
  height: 34px;
}
.activity .period:hover,
.line:hover {
  background: var(--soft);
}
.line.selected {
  background: var(--accent);
  box-shadow: inset 2px 0 var(--blue);
}
.line .entry {
  display: grid;
  grid-template-columns: 46px 26px minmax(0, 1fr);
  gap: 0;
  text-align: left;
  padding-right: 8px;
  font-size: 13.5px;
}
time,
.hash,
.project,
.reason {
  font-size: 12px;
  color: var(--sub);
}
.entry svg {
  color: var(--sub);
}
.selected svg {
  color: var(--blue);
}
.project {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
  padding-right: 8px;
}
.project i {
  height: 8px;
  width: 8px;
  border-radius: 2px;
  flex: none;
}
.project:hover,
.detail:hover .hash {
  color: var(--blue);
  text-decoration: underline;
}
.line .detail {
  display: grid;
  grid-template-columns: var(--hash) repeat(2, var(--num));
  font: 12px var(--font-mono);
  gap: 0;
  text-align: right;
}
.added,
.removed {
  overflow: hidden;
  text-overflow: ellipsis;
}
.hash {
  text-align: left;
}
.added {
  color: var(--green);
}
.removed {
  color: var(--red);
}
.reason {
  grid-column: span 2;
}
@container (max-width:680px) {
  .line {
    --hash: 58px;
    padding-inline: 8px;
  }
}
@container (max-width:550px) {
  .line {
    --hash: 0px;
  }
  .hash {
    visibility: hidden;
  }
}
@container (max-width:430px) {
  .line {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .project {
    display: none;
  }
  .line .entry {
    grid-template-columns: 42px minmax(0, 1fr);
  }
  .entry svg {
    display: none;
  }
}
</style>
