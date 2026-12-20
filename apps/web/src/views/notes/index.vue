<script setup lang="ts">
import type { Note } from '@gitpulse/shared';
import { iso } from '@gitpulse/shared';
import { addDays, parseISO } from 'date-fns';
import { CalendarDays, ChevronLeft, ChevronRight, List, NotebookPen, Plus, Search } from 'lucide-vue-next';
import { computed, nextTick, ref, watch } from 'vue';
import { Button, Input } from '@/components/ui';
import EmptyState from '@/components/ui/EmptyState.vue';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import { detailsHidden } from '@/layouts/desktop';
import DetailSplit from '@/layouts/DetailSplit.vue';
import NoteCalendar from './components/NoteCalendar.vue';
import NoteEditor from './components/NoteEditor.vue';
import NoteEntry from './components/NoteEntry.vue';
import { useNotes } from './composables/useNotes';

const { cancel, today, date, calendar, query, busy, editing, records, project, edit, save }
  = useNotes();
const searchLabel = ref<HTMLLabelElement>();
const journal = ref<HTMLElement>();
const heading = ref<HTMLElement>();
const shortDate = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' });
const fullDate = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' });
const weekday = new Intl.DateTimeFormat('zh-CN', { weekday: 'short' });
function describe(value: string) {
  const now = today();
  const format = now.slice(0, 4) === value.slice(0, 4) ? shortDate : fullDate;
  const day = parseISO(value);
  return [now === value ? '今天' : '', format.format(day), weekday.format(day)].filter(Boolean).join(' · ');
}
const groups = computed(() => {
  const dates = new Map<string, Note[]>();
  for (const note of records.value) {
    const items = dates.get(note.date);
    if (items)
      items.push(note);
    else
      dates.set(note.date, [note]);
  }
  return Array.from(dates, ([day, items]) => ({ day, items }));
});
function choose(day: string) {
  date.value = day;
  calendar.value = true;
  detailsHidden.value = false;
  void nextTick(() => heading.value?.scrollIntoView({ block: 'nearest' }));
}
function shift(days: number) {
  date.value = iso(addDays(parseISO(date.value), days));
}
let opener: HTMLElement | null = null;
function start(note?: Note) {
  opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  void edit(note);
}
watch(() => Boolean(editing.value || busy.value), async (locked) => {
  if (locked)
    return;
  await nextTick();
  const target = opener?.isConnected && opener !== document.body ? opener : heading.value;
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'nearest' });
  opener = null;
});
function move(event: KeyboardEvent, direction: number) {
  const rows = Array.from(journal.value?.querySelectorAll<HTMLButtonElement>('.edit-record') ?? []);
  const index = rows.indexOf(event.target as HTMLButtonElement);
  if (index >= 0) {
    event.preventDefault();
    rows[index + direction]?.focus();
  }
}
</script>

<template>
  <section class="desktop-page notes">
    <div class="page-head">
      <h1>工作记录</h1>
      <div class="grow" />
      <SelectionRail class="segment" aria-label="记录视图">
        <Button :aria-pressed="calendar" variant="outline" @click="calendar = true; detailsHidden = false">
          <CalendarDays :size="15" />日历
        </Button>
        <Button :aria-pressed="!calendar" variant="outline" @click="calendar = false">
          <List :size="15" />时间线
        </Button>
      </SelectionRail>
      <Button :disabled="busy || !!editing" @click="start()">
        <Plus :size="16" />添加记录
      </Button>
    </div>
    <DetailSplit>
      <section ref="journal" class="journal">
        <NoteEditor v-model="editing" :busy="busy" @cancel="cancel" @save="save" />
        <div ref="heading" class="toolbar heading" tabindex="-1">
          <h2>{{ calendar ? describe(date) : '全部记录' }}</h2>
          <small aria-live="polite">{{ records.length }} 条</small>
          <div v-if="calendar" class="pager">
            <Button variant="ghost" uniform aria-label="前一天" title="前一天" @click="shift(-1)">
              <ChevronLeft />
            </Button>
            <Button variant="ghost" uniform aria-label="后一天" title="后一天" @click="shift(1)">
              <ChevronRight />
            </Button>
          </div>
          <div class="grow" />
          <label ref="searchLabel" class="query">
            <Search :size="15" />
            <Input v-model="query" type="search" :placeholder="calendar ? '搜索当天记录' : '搜索全部记录'" aria-label="搜索记录" @keydown.esc="query = ''" />
          </label>
        </div>
        <EmptyState
          v-if="!records.length && !editing"
          :icon="query.trim() ? Search : NotebookPen"
          :title="query.trim() ? '没有匹配的记录' : calendar ? '当天还没有工作记录' : '还没有工作记录'"
        >
          <Button v-if="query.trim() && calendar" variant="outline" @click="calendar = false; searchLabel?.control?.focus()">
            在全部记录中搜索
          </Button>
          <Button v-else-if="query.trim()" variant="outline" @click="query = ''; searchLabel?.control?.focus()">
            清除搜索
          </Button>
          <Button v-else variant="outline" :disabled="busy" @click="start()">
            写一条记录
          </Button>
        </EmptyState>
        <div class="timeline" @keydown.up="move($event, -1)" @keydown.down="move($event, 1)">
          <section v-for="group in groups" :key="group.day" class="day">
            <div v-if="!calendar" class="day-label">
              <button :title="`查看 ${group.day} 的日历`" @click="choose(group.day)">
                <time :datetime="group.day">{{ describe(group.day) }}</time>
                <ChevronRight :size="14" />
              </button>
              <small>{{ group.items.length }} 条</small>
            </div>
            <NoteEntry
              v-for="n in group.items" :key="n.id" :note="n" :project="project(n.pid)"
              :disabled="busy || !!editing" :active="editing?.id === n.id"
              @edit="start(n)" @remove="save(n, true)"
            />
          </section>
        </div>
      </section>
      <template #detail>
        <NoteCalendar v-model="date" :today="today" @choose="calendar = true" />
      </template>
    </DetailSplit>
  </section>
</template>

<style scoped>
.journal {
  padding: var(--page-y) var(--page-x);
  min-width: 0;
  container-type: inline-size;
}
.heading {
  gap: 9px;
  padding-bottom: 12px;
  border-bottom: var(--hairline) solid var(--color-border);
}
.heading h2 {
  font-size: 15px;
}
small {
  color: var(--sub);
  font-size: 12px;
}
.pager {
  display: flex;
  gap: 1px;
}
.pager button {
  height: 28px;
  width: 28px;
  color: var(--sub);
}
.query {
  display: flex;
  position: relative;
  align-items: center;
  max-width: 100%;
}
.query svg {
  position: absolute;
  left: 11px;
  pointer-events: none;
  color: var(--sub);
}
.query input {
  padding-left: 34px;
  width: 202px;
}
.day-label {
  display: flex;
  gap: 8px;
  align-items: center;
  margin-top: 18px;
  padding-block: 4px;
}
.day-label button {
  display: inline-flex;
  align-items: center;
  gap: 3px;
  font-size: 14px;
  font-weight: 600;
  background: transparent;
  border: 0;
  padding: 3px 0;
}
.day-label button:hover {
  color: var(--blue);
}
.day-label svg {
  color: var(--sub);
}
@container (max-width: 510px) {
  .query,
  .query input {
    width: 100%;
  }
}
html[data-density='compact'] .day-label {
  margin-top: 9px;
}
</style>
