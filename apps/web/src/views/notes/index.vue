<script setup lang="ts">
import { iso } from '@gitpulse/shared';
import { addDays, parseISO } from 'date-fns';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  List,
  NotebookPen,
  Pencil,
  Plus,
  Trash2,
} from 'lucide-vue-next';
import { Button, Input } from '@/components/ui';
import SelectionRail from '@/components/ui/SelectionRail.vue';
import { detailsHidden } from '@/layouts/desktop';
import DetailSplit from '@/layouts/DetailSplit.vue';
import NoteCalendar from './components/NoteCalendar.vue';
import NoteEditor from './components/NoteEditor.vue';
import { useNotes } from './composables/useNotes';

const { cancel, today, date, calendar, query, busy, editing, records, project, edit, save }
  = useNotes();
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
      <Button :disabled="busy || !!editing" @click="edit()">
        <Plus :size="16" />添加记录
      </Button>
    </div>
    <DetailSplit>
      <section class="journal">
        <NoteEditor v-model="editing" :busy="busy" @cancel="cancel" @save="save" />
        <div class="toolbar">
          <Button
            v-if="calendar"
            variant="ghost"
            aria-label="前一天"
            @click="date = iso(addDays(parseISO(date), -1))"
          >
            <ChevronLeft />
          </Button><strong>{{ calendar ? date : '全部记录' }}</strong><Button
            v-if="calendar"
            variant="ghost"
            aria-label="后一天"
            @click="date = iso(addDays(parseISO(date), 1))"
          >
            <ChevronRight />
          </Button>
          <small class="count" aria-live="polite">{{ records.length }} 条</small>
          <div class="grow" />
          <Input v-model="query" type="search" placeholder="搜索记录" aria-label="搜索记录" />
        </div>
        <div v-if="!records.length" class="empty">
          <NotebookPen :size="24" />
          <strong>{{
            query ? '没有匹配的记录' : calendar ? '当天还没有工作记录' : '还没有工作记录'
          }}</strong>
          <Button v-if="query" variant="link" @click="query = ''">
            清除搜索
          </Button>
          <Button v-else-if="!editing" variant="link" @click="edit()">
            写一条记录
          </Button>
        </div>
        <TransitionGroup name="record" tag="div" class="timeline">
          <article v-for="n in records" :key="n.id">
            <div class="toolbar muted">
              <time>{{ calendar ? '' : n.date }} {{ n.time }}</time>
              <span class="category">{{ n.category }}</span>
              {{ project(n.pid) }}
              <div class="grow" />
              <Button
                variant="ghost"
                :disabled="busy || !!editing"
                aria-label="编辑记录"
                @click="edit(n)"
              >
                <Pencil :size="14" />
              </Button>
              <Button
                variant="ghost"
                aria-label="删除记录"
                :disabled="busy || !!editing"
                @click="save(n, true)"
              >
                <Trash2 :size="14" />
              </Button>
            </div>
            <p>{{ n.text }}</p>
          </article>
        </TransitionGroup>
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
}
.count,
.category {
  padding: 2px 7px;
  border-radius: 5px;
  font-size: 12px;
  background: var(--soft);
  color: var(--sub);
}
.timeline {
  position: relative;
}
time {
  font-size: 12px;
  color: var(--ink);
  font-weight: 550;
}
article::before {
  content: '';
  position: absolute;
  left: -4px;
  top: 12px;
  width: 7px;
  height: 7px;
  background: var(--weak);
  border-radius: 50%;
  box-shadow: 0 0 0 4px var(--paper);
}
article:hover::before {
  background: var(--blue);
}
article .toolbar {
  font-size: 12px;
}
article button:last-child:hover {
  color: var(--red);
}
.empty strong {
  color: var(--ink);
}
.empty svg {
  color: var(--weak);
}
@media (prefers-reduced-motion: no-preference) {
  .record-enter-active,
  .record-move {
    transition:
      transform 0.2s ease-out,
      opacity 0.2s;
  }
  .record-enter-from {
    opacity: 0;
    transform: translateY(5px);
  }
  article::before {
    transition: background 0.15s;
  }
}
.empty {
  text-align: center;
  padding: 65px 0;
}
article {
  position: relative;
  margin-left: 4px;
  border-left: 1px solid var(--line);
  padding: 0 0 12px 18px;
}
article:first-child {
  margin-top: 20px;
}
article:last-child {
  border-color: transparent;
}
article p {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
  margin: 8px 0;
  line-height: 1.8;
  font-size: 14px;
}
input[type='search'] {
  max-width: 180px;
}

.category {
  color: var(--blue);
  background: var(--accent);
  overflow-wrap: anywhere;
}
article .toolbar {
  overflow-wrap: anywhere;
}
html[data-density='compact'] article {
  padding-bottom: 4px;
}
html[data-density='compact'] article p {
  margin-block: 3px;
}
</style>
